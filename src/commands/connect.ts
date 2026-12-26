import { confirm } from "@inquirer/prompts";
import { Command } from "commander";
import { BACKUP_DIR } from "../services/backup.service";
import { runConnectWorkflow } from "../services/connect.service";
import { AttemptDetails, sessionCache } from "../services/session-cache.service";
import { askDatabase, askHost, askPassword, askPort, askRestoreDatabaseName, askSslMode, askUsername } from "../utils/inputs";

async function askConnection(target: string, maintenance = false) {
    return {
        host: await askHost(),
        port: await askPort(),
        database: maintenance ? "postgres" : await askDatabase(),
        username: await askUsername(),
        ssl: await askSslMode(target)
    };
}

const prompts = { confirm, askConnection, askPassword, askRestoreDatabaseName };

export async function runAttempts(
    operation: AttemptDetails["operation"],
    input = prompts,
    workflow = runConnectWorkflow,
    interactive = Boolean(process.stdin.isTTY)
): Promise<boolean> {
    while (true) {
        const cached = sessionCache.get();
        let attempt: AttemptDetails | undefined;
        if (cached?.operation === operation) {
            console.log("Previous PostgreSQL connection details found.");
            for (const [label, config] of [["Backup source", cached.sourceConfig], ["Restore destination", cached.localConfig]] as const) {
                if (config) {
                    console.log(`${label}: ${config.host}:${config.port}/${config.database} as ${config.username} (SSL ${config.ssl ? "required" : "disabled"})`);
                }
            }
            if (cached.restoreDatabaseName) console.log(`Restore database: ${cached.restoreDatabaseName}`);
            if (cached.backupFilePath) console.log(`Backup file: ${cached.backupFilePath}`);
            if (cached.destinationMayHaveChanged) console.warn("The previous restore may have changed the destination database.");
            console.log(`Cache expires in ${Math.ceil(sessionCache.getRemainingTTL() / 1000)} seconds.`);
            if (await input.confirm({ message: "Would you like to continue with the last attempted credentials?", default: true })
                && sessionCache.has()) {
                attempt = cached;
            } else {
                sessionCache.clear();
            }
        }

        if (!attempt) {
            const sourceConfig = await input.askConnection("backup source");
            attempt = { operation, sourceConfig, backupOutputDirectory: BACKUP_DIR };
            if (operation === "restore") {
                const suggestedName = `${sourceConfig.database}_restore`
                    .replace(/[^a-zA-Z0-9_$]/g, "_")
                    .replace(/^[^a-zA-Z_]+/, "_")
                    .slice(0, 63);
                attempt.restoreDatabaseName = await input.askRestoreDatabaseName(suggestedName);
                attempt.localConfig = await input.askConnection("restore destination", true);
            }
        }

        const sourcePassword = attempt.backupFilePath ? "" : await input.askPassword("Enter backup source password");
        const localPassword = attempt.localConfig ? await input.askPassword("Enter restore destination password") : "";
        try {
            await workflow({
                sourceConfig: { ...attempt.sourceConfig, password: sourcePassword },
                localConfig: attempt.localConfig && { ...attempt.localConfig, password: localPassword },
                restoreDatabaseName: attempt.restoreDatabaseName,
                shouldRestore: operation === "restore",
                backupFilePath: attempt.backupFilePath,
                onBackupReady: (path) => {
                    if (operation === "restore") attempt.backupFilePath = path;
                },
                onRestoreStart: () => { attempt.destinationMayHaveChanged = true; },
                confirmRecreate: (database) => input.confirm({
                    message: `Drop and recreate the restore database "${database}" to apply the compatibility fix?`,
                    default: false
                })
            });
            sessionCache.clear();
            return true;
        } catch (error) {
            if (error instanceof Error && error.name === "ExitPromptError") throw error;
            let message = error instanceof Error ? error.message : "Unknown error";
            for (const secret of [sourcePassword, localPassword].filter(Boolean).sort((a, b) => b.length - a.length)) {
                message = message.replaceAll(secret, "[redacted]");
            }
            console.error(`Failed to execute operations\n${message}`);
            sessionCache.set(attempt);
            console.log("Connection details have been temporarily cached for 5 minutes. Your password has not been saved.");
            if (attempt.destinationMayHaveChanged) console.warn("The restore may have changed the destination database.");
            if (!interactive || !await input.confirm({ message: `Retry ${operation}?`, default: false })) return false;
        }
    }
}

export function registerConnectCommand(program: Command): void {
    program
        .command("start")
        .option("-R, --restore", "Restore backup into a local database")
        .description("Connect to PostgreSQL and create backup")
        .action(async (options) => {
            try {
                console.log("\nPostgreSQL Backup Utility\n");
                if (!await runAttempts(options.restore ? "restore" : "backup")) process.exitCode = 1;
            } catch (error) {
                if (error instanceof Error && error.name === "ExitPromptError") {
                    process.exitCode = 130;
                } else {
                    console.error(error instanceof Error ? error.message : "Unknown error");
                    process.exitCode = 1;
                }
            } finally {
                sessionCache.clear();
            }
        });
}
