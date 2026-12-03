#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

// Config is resolved from the folder the harness starts us in.
const server = createServer({ cwd: process.cwd() });
await server.connect(new StdioServerTransport());
