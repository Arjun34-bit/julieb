import type { PostgresConfig } from "./postgres.service";

type Connection = Omit<PostgresConfig, "password">;

export interface AttemptDetails {
    operation: "backup" | "restore";
    sourceConfig: Connection;
    localConfig?: Connection;
    restoreDatabaseName?: string;
    backupFilePath?: string;
    backupOutputDirectory: string;
    destinationMayHaveChanged?: boolean;
}

function copyConnection({ host, port, username, database, ssl }: Connection): Connection {
    return { host, port, username, database, ssl };
}

function copyDetails(config: AttemptDetails): AttemptDetails {
    return {
        operation: config.operation,
        sourceConfig: copyConnection(config.sourceConfig),
        localConfig: config.localConfig && copyConnection(config.localConfig),
        restoreDatabaseName: config.restoreDatabaseName,
        backupFilePath: config.backupFilePath,
        backupOutputDirectory: config.backupOutputDirectory,
        destinationMayHaveChanged: config.destinationMayHaveChanged
    };
}

type Session = AttemptDetails & { databaseType: "PostgreSQL"; createdAt: number; expiresAt: number };
const TTL = 300_000;
let session: Session | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function clear(): void {
    clearTimeout(timer);
    timer = undefined;
    session = undefined;
}

function isExpired(): boolean {
    return session !== undefined && Date.now() >= session.expiresAt;
}

function get(): Session | undefined {
    if (isExpired()) clear();
    if (session) return { ...session, ...copyDetails(session) };
}

export const sessionCache = {
    set(config: AttemptDetails): void {
        clear();
        const createdAt = Date.now();
        session = { ...copyDetails(config), databaseType: "PostgreSQL", createdAt, expiresAt: createdAt + TTL };
        timer = setTimeout(clear, TTL);
        timer.unref();
    },
    get,
    has: () => get() !== undefined,
    clear,
    getRemainingTTL: () => Math.max(0, (get()?.expiresAt ?? 0) - Date.now()),
    isExpired
};

process.once("exit", clear);
