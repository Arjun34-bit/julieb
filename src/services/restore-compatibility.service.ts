import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os";
import { join } from "node:path"
import { once } from "node:events";
import { finished } from "node:stream/promises";
import { createInterface } from "node:readline";
import { PostgresConfig } from "./postgres.service";


interface CommandResult {
    stdout: string;
    stderr: string;
}


class CommandExecutionError extends Error {
    constructor(
        public readonly command: string,
        public readonly exitCode: number | null,
        public readonly signal: NodeJS.Signals | null,
        public readonly stdout: string,
        public readonly stderr: string
    ) {
        super(
            `${command} failed. Exit code: ${exitCode}, Signal: ${signal ?? "none"}.\n ${stderr}`
        )

        this.name = "CommandExecutionError"
    }
}


function executeCommand(
    command: string,
    args: string[],
    config: PostgresConfig
): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            env: {
                ...process.env,
                PGPASSWORD: config.password,
                PGSSLMODE: config.ssl ? "require" : "disable",
            },
            stdio: ["ignore", "ignore", "pipe"],
        });

        let stdout = " ";
        let stderr = " ";


        // child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8")


        // child.stdout.on("data", (chunk: string) => {
        //     stdout += chunk;
        // })

        child.stderr.on("data", (chunk: string) => {
            stderr += chunk
        })


        child.once("error", (error) => {
            reject(error);
        })

        child.once("close", (exitCode, signal) => {
            if(exitCode === 0){
                resolve({stdout, stderr});
                return;
            }


            reject(
                new CommandExecutionError(
                    command,
                    exitCode,
                    signal,
                    stdout,
                    stderr
                )
            )
        })
    })
}


const identifier = '(?:"(?:[^"]|"")*"|[\\w$]+)';
const columnOptions = new RegExp(
    "^(\\s*ALTER TABLE(?: ONLY)? " + identifier + "(?:\\." + identifier +
    ")? ALTER COLUMN " + identifier + " SET \\()(.+)(\\);\\s*)$",
    "i"
);

function cleanColumnOptions(line: string): string | undefined {
    const match = columnOptions.exec(line);
    if (!match) return line;
    const options = match[2].match(/(?:'(?:''|[^'])*'|[^,'])+/g);
    if (!options) return line;

    const retained = options.filter((option) =>
        !/^\s*"?pg_attver"?\s*=\s*(?:\d+|'\d+(?:\/\d+)?')\s*$/i.test(option)
    );
    if (retained.length === options.length) return line;
    if (retained.length) return match[1] + retained.join(",").trim() + match[3];
}

export async function createCleanSqlFile(
    sourcePath: string,
    destinationPath: string,
): Promise<void> {
    const reader = createInterface({
        input: createReadStream(sourcePath, { encoding: "utf-8" }),
        crlfDelay: Infinity
    })

    const writer = createWriteStream(destinationPath, {
        encoding: "utf8"
    })

    const finishedPromise = finished(writer);


    let sectionType: string | undefined;
    let inCopyData = false;
    try {
        for await (const line of reader) {
            let output: string | undefined = line;
            if (inCopyData) {
                if (line === "\\.") inCopyData = false;
            } else {
                const section = /^-- (?:Name|Data for Name): .*; Type: ([^;]+); Schema: /.exec(line);
                if (section) sectionType = section[1];
                if (/^COPY .* FROM stdin;$/i.test(line)) inCopyData = true;
                if (sectionType === "TABLE") output = cleanColumnOptions(line);
                if (!sectionType && /^\s*SET\s+transaction_timeout\s*=\s*0\s*;\s*$/i.test(line)) {
                    output = undefined;
                }
            }
            if (output !== undefined && !writer.write(output + "\n")) {
                await once(writer, "drain")
            }
        }

        writer.end();
        await finishedPromise
    } catch (error) {
        reader.close();
        writer.destroy();


        await finishedPromise.catch(() => undefined)
        throw error;
    }
}


export async function restoreBackupUsingSql(
    config: PostgresConfig,
    backupFilePath: string
): Promise<void> {
    const temporaryDirectory = await mkdtemp(
        join(tmpdir(), "juleb-restore-")
    )


    const rawSqlPath = join(temporaryDirectory, "backup.sql");
    const cleanedSqlPath = join(temporaryDirectory, "backup-cleaned.sql")

    try {
        console.log("\nConverting backup archive into SQL...")

        await executeCommand(
            "pg_restore",
            [
                "--no-owner",
                "--no-privileges",
                "--file",
                rawSqlPath,
                backupFilePath
            ],
            config
        )

        console.log("Applying known PostgreSQL compatibility fix...")

        await createCleanSqlFile(rawSqlPath, cleanedSqlPath)


        console.log("Restore database using SQL...")


        await executeCommand(
            "psql",
            [
                "-X",
                "--host",
                config.host,
                "--port",
                String(config.port),
                "--username",
                config.username,
                "--dbname",
                config.database,
                "-v",
                "ON_ERROR_STOP=1",
                "--file",
                cleanedSqlPath
            ],
            config
        )


        console.log("SQL-based restoration completed successfully.")
    } finally {
        await rm(temporaryDirectory, {
            recursive: true,
            force: true
        })
    }
}
