import { confirm, input, password } from "@inquirer/prompts";


interface ConnectOptions {
  restore?: boolean
}

export function generateRandom() {
  return Math.floor(Math.random() * 90) + 10;
}

export async function askPassword(message = "Enter Password"): Promise<string> {
  const value = await password({
    message,
    mask: "*",
  });

  return value;
}

export async function askHost(defaultValue: string = "localhost"): Promise<string> {
  const value = await input({
    message: "Enter Host",
    default: defaultValue,
    validate: (value) => !!value.trim() || "Host is required"
  });

  return value.trim();
}

export async function askPort(defaultValue: Number = 5432): Promise<string> {
  const value = await input({
    message: "Enter Port",
    validate: (value) =>
      /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535
        ? true
        : " Enter a valid Port between 1 and 65535",
    default: defaultValue.toString()
  });

  return value;
}

export async function askDatabase(defaultValue: string = "postgres"): Promise<string> {
  const value = await input({
    message: "Enter Database",
    validate: (value) => !!value.trim() || "Database name is required",
    default: defaultValue
  });

  return value;
}

export function askSslMode(target: string): Promise<boolean> {
  return confirm({ message: `Require SSL for the ${target} database?`, default: false });
}

export async function askUsername(): Promise<string> {
  const value = await input({
    message: "Enter Username",
    validate: (value) => !!value.trim() || "Username is required"
  });

  return value.trim();
}


export async function askRestoreDatabaseName(suggestedName: string): Promise<string> {

  const useSuggestedName = await confirm({
    message: `Use suggested local database name ${suggestedName} ?`,
    default: true
  })

  if(useSuggestedName){
    return suggestedName
  }


  return input({
        message: "Enter Local Database Name",
        validate: value =>
            /^[a-zA-Z_][a-zA-Z0-9_$]{0,62}$/.test(value)
                ? true
                : "Enter a valid PostgreSQL database name"
    });
}
