import path from "node:path";
import { spawn } from "node:child_process";
import fs from 'node:fs/promises'
import { PostgresConfig } from "./postgres.service";
import ora from "ora";


export const BACKUP_DIR = path.resolve(process.cwd(), 'backups')


function generateBackupFileName(database: string): string {
    const timestamp = new Date()
        .toISOString()
        .replace(/T/, '_')
        .replace(/:/g, '-')
        .replace(/\..+/, '')
        .replace(/Z/, '')


    return `${database}_${timestamp}.dump`;
}


async function ensureBackupDirectory(): Promise<void> {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
}


function getBackupFilePath(database: string): string {
    const fileName = generateBackupFileName(database)

    return path.join(BACKUP_DIR, fileName);
}


function formatBytes(bytes: number): string {
    if(bytes < 1024) return `${bytes}B`;

    const units = ['KB', 'MB', 'GB', 'TB']

    let size = bytes / 1024;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length -1){
        size /= 1024;
        unitIndex++;
    }

    return `${size.toFixed(2)} ${units[unitIndex]}`;
}



async function executePgDump(
    config: PostgresConfig,
    backupFilePath: string
): Promise<void> {

    const args =[
        '-h', config.host,
        '-p',config.port,
        '-U',config.username,
        '-d', config.database,
        '-Fc',
        '-f', backupFilePath
    ]

    return new Promise((resolve, reject) => {

        const spinner = ora('Starting PostgresSQL backup...').start()


        let settled = false;

        const child = spawn('pg_dump', args, {
            env: {
                ...process.env,
                PGPASSWORD: config.password,
                PGSSLMODE: config.ssl ? 'require' : 'disable'
            },
            stdio: ['ignore', 'ignore', 'pipe', ]
        });

        let errorOutput = '';


        const progressTimer = setInterval(() => {
            fs.stat(backupFilePath)
                .then((stats) => {
                    spinner.text = `Creating backup....${formatBytes(stats.size)} written`
                })
                .catch(() => {

                })
        }, 500);

        const cleanup = () => {
            clearInterval(progressTimer)
        }

        const fail = (error: Error) => {
            if (settled) return;

            settled = true;
            cleanup()

            spinner.fail('PostgresSQL backup failed')

            reject(error);
        }


        child.stderr.on('data', (data: Buffer) => {
            errorOutput += data.toString();
        });

        child.on('error', (error) => {
            fail(new Error(`Failed to start pg_dump: ${error.message}`))
        })

        child.on('close', async (code, signal) => {

            if (settled) return;

            if (code !== 0){
                fail(
                    new Error(
                        `pg_dump failed. Exit code: ${code}, Signal: ${signal ?? 'none'}.\n${errorOutput}`
                    )
                );
                return;
            }

            try {

                const stats = await fs.stat(backupFilePath);

                 if(!stats.isFile() || stats.size === 0){
                    throw new Error('Backup file is missingor empty.')
                }

                settled = true
                cleanup();

                spinner.succeed(`Backup created Successfully (${formatBytes(stats.size)})`)

                resolve();
                
            } catch (error) {
                fail(
                    error instanceof Error
                        ? error
                        : new Error(String(error))
                );
            }
        })
    })
}


export async function validateBackup(backupFilePath: string): Promise <void> {

    return new Promise((resolve, reject) => {

        const spinner = ora('Validating backup archieve...').start();

        const child = spawn(
            'pg_restore',
            ['--list', backupFilePath],
            {
                stdio:  ['ignore', 'ignore', 'pipe']
            }
        );

        let errorOutput = '';

        child.stderr.on('data', (data: Buffer) => {
            errorOutput += data.toString();
        });

        child.on('error', (error) => {
            spinner.fail('Backup validation failed');

            reject(new Error(`Failed to start pg_restore: ${error.message}`))
        })

        child.on('close', (code) => {

            if(code === 0){
                spinner.succeed('Backup archive validated successfully');

                resolve();
                return;
            }

            spinner.fail('Backup archive validation failed');

            reject(new Error(`pg_restore failed with exit code ${code} .\n ${errorOutput}`))
        })
    })

}



export async function createBackup(config: PostgresConfig): Promise<string> {

    await ensureBackupDirectory();

    const backupFilePath = getBackupFilePath(config.database)

    console.log('\n Preparing PostgreSQL backup...')
    console.log(`Database: ${config.database}`)
    console.log(`Backup Location : ${backupFilePath}\n`)


    try {

        await executePgDump(config, backupFilePath)

        await validateBackup(backupFilePath)

        console.log('\nBackup saved successfully!')
        console.log(`location : ${backupFilePath}`)


        return backupFilePath;
        
    } catch (error) {
        // await fs.rm(backupFilePath, { force: true })

        throw error;
    }
}
