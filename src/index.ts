#!/usr/bin/env node

// Existing CLI imports and implementation



import { Command } from "commander";
import chalk from "chalk";
import { registerConnectCommand } from "./commands/connect";

const program = new Command();

program
  .name("julieb")
  .description("PostgresSQL Backup and Restore CLI")
  .version("0.1.0");

program
  .command("hello")
  .description("Testing julieb........")
  .action(() => {
    console.log(chalk.green("Welcome to julieb"));
    console.log(chalk.gray("PostgresSQL Backup Management CLI"));
  });



  registerConnectCommand(program)

program.parseAsync();
