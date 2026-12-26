import { spawn } from "node:child_process"
import ora from "ora";
import { PostgresConfig } from "./postgres.service";
import { settings } from "node:cluster";
import { restoreBackupUsingSql } from "./restore-compatibility.service";



interface RestoreCommandError extends Error {
    stderr?: string
}


function isTransactionTimeoutCompatibilityError(
    error: unknown
): boolean {
    if(!(error instanceof Error)){
        return false;
    }

    const stderr = (error as RestoreCommandError).stderr ?? error.message;

    const unsupportedParamater = /unrecognized configuration parameter\s+"transaction_timeout"/i.test(stderr)


    const incompatibleStatement = /Command was:\s*SET\s+transaction_timeout\s*=\s*0|s*;/i.test(stderr)

    return unsupportedParamater && incompatibleStatement
}



function executePgRestore(
    config: PostgresConfig,
    backupFilePath: string
): Promise<void> {
    return new Promise((resolve, reject) => {
        const args = [
            "--host",
            config.host,
            "--port",
            String(config.port),
            "--username",
            config.username,
            "--dbname",
            config.database,
            "--no-owner",
            "--no-privileges",
            "--exit-on-error",
            backupFilePath
        ];

        const child = spawn("pg_restore", args, {
            env: {
                ...process.env,
                PGPASSWORD: config.password
            },
            stdio: ["ignore", "ignore", "pipe"],
        })


        let stderr = "";

        child.stderr.setEncoding("utf8");

        child.stderr.on("data", (chunk: string) => {
            stderr += chunk
        })

        child.once("error", (error) => {
            reject(error)
        })

        child.once("close", (exitCode, signal) => {
            if(exitCode === 0){
                resolve()
                return;
            }


            const error= new Error(
                `pg_restore failed. Exit code: ${exitCode}, Signal: ${signal ?? "none"}. \n${stderr}`
            ) as RestoreCommandError

            error.stderr = stderr
            reject(error)
        })
    })
}

export async function restoreBackup(
    config: PostgresConfig,
    backupFilePath: string,
    resetDatabase: () => Promise<void>
): Promise<void> {

    // return new Promise((resolve, reject) => {

    //     const spinner = ora("Restoring database...").start();


    //     const args = [
    //         "-h", config.host,
    //         "-p", String(config.port),
    //         "-U", config.username,
    //         "-d", config.database,
    //         "--no-owner",
    //         "--no-privileges",
    //         "--exit-on-error",
    //         backupFilePath 
    //     ]


    //     const child = spawn("pg_restore", args , {
    //         env: {
    //             ...process.env,
    //             PGPASSWORD: config.password
    //         },
    //         stdio: ["ignore", "ignore", "pipe"]
    //     });


    //     let errorOutput = "";
    //     let settled = false;

    //     child.stderr.on("data", (data: Buffer) => {
    //         errorOutput += data.toString();
    //     });

    //     child.on("error", error => {
    //         if(settled) return;

    //         settled = true;
    //         spinner.fail("Failed to start pg_restore");

    //         reject(error);
    //     });

    //     child.on("close", (code, signal) => {

    //         if(settled) return;


    //         settled = true;


    //         if(code === 0){
    //             spinner.succeed("Database resotred successfully")
    //             resolve();
    //         } else {

    //             spinner.fail("Database restoration failed")

    //             reject(new Error(`pg_restore failed. Exit code: ${code}, Signal: ${signal ?? "none"}.\n ${errorOutput}`))
    //         }

    //     })
    // })

    try {
        await executePgRestore(config, backupFilePath)

        console.log("Database restored successfully using pg_restore.")
        return
    } catch (error) {
        if(!isTransactionTimeoutCompatibilityError(error)){
            throw error
        }

        console.warn("\nNative restore encountered a known PostgreSQL compatibility issue.")

        console.log("Switching to SQL-based compatibility restoration...")

        await resetDatabase();


        await restoreBackupUsingSql(config,  backupFilePath)
    }
}