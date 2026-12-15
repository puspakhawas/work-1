#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Data lives in ../data relative to the compiled dist/ (or src/ during dev).
const DATA_DIR = path.resolve(__dirname, "..", "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const INVENTORY_FILE = path.join(DATA_DIR, "inventory.csv");
const TODOS_FILE = path.join(DATA_DIR, "todos.json");

type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  description: string;
};

type InventoryRow = {
  product_id: string;
  product_name: string;
  quantity: number;
  reorder_level: number;
  location: string;
  last_updated: string;
};

type Todo = {
  id: string;
  title: string;
  notes?: string;
  priority: "low" | "medium" | "high";
  status: "open";
  createdAt: string;
};

async function readProducts(): Promise<Product[]> {
  const raw = await fs.readFile(PRODUCTS_FILE, "utf-8");
  return JSON.parse(raw) as Product[];
}

function parseCsv(content: string): InventoryRow[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  const rows: InventoryRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(",").map((v) => v.trim());
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = values[idx] ?? "";
    });
    rows.push({
      product_id: record["product_id"] ?? "",
      product_name: record["product_name"] ?? "",
      quantity: Number(record["quantity"] ?? 0),
      reorder_level: Number(record["reorder_level"] ?? 0),
      location: record["location"] ?? "",
      last_updated: record["last_updated"] ?? "",
    });
  }
  return rows;
}

async function readInventory(): Promise<InventoryRow[]> {
  const raw = await fs.readFile(INVENTORY_FILE, "utf-8");
  return parseCsv(raw);
}

async function readTodos(): Promise<Todo[]> {
  try {
    const raw = await fs.readFile(TODOS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Todo[]) : [];
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as { code: string }).code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function writeTodos(todos: Todo[]): Promise<void> {
  await fs.mkdir(path.dirname(TODOS_FILE), { recursive: true });
  await fs.writeFile(TODOS_FILE, JSON.stringify(todos, null, 2) + "\n", "utf-8");
}

function formatProduct(p: Product): string {
  return [
    `ID: ${p.id}`,
    `Name: ${p.name}`,
    `Category: ${p.category}`,
    `Price: $${p.price.toFixed(2)} (${p.unit})`,
    `Description: ${p.description}`,
  ].join("\n");
}

const server = new McpServer({
  name: "smallbiz-mcp-server",
  version: "1.0.0",
});

// Tool 1: Look up a product by name, ID, or category.
server.tool(
  "lookup_product",
  "Look up a product in the catalog by name, ID, or category. Returns matching products with price and details.",
  {
    query: z
      .string()
      .min(1)
      .describe("Search term: product name, product ID (e.g. P001), or category (e.g. Beverages)"),
  },
  async ({ query }) => {
    const products = await readProducts();
    const q = query.toLowerCase().trim();
    const matches = products.filter((p) => {
      return (
        p.id.toLowerCase() === q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });

    if (matches.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: `No products found matching "${query}". Try a product name, ID (e.g. P001), or category (e.g. Beverages, Home, Stationery).`,
          },
        ],
      };
    }

    const header = `Found ${matches.length} product${matches.length === 1 ? "" : "s"} matching "${query}":`;
    const body = matches.map((p) => formatProduct(p)).join("\n\n---\n\n");
    return {
      content: [{ type: "text", text: `${header}\n\n${body}` }],
    };
  }
);

// Tool 2: Check stock for a product from the inventory CSV.
server.tool(
  "check_stock",
  "Check current stock level for a product from the inventory CSV. Accepts a product ID or name. Reports quantity, location, reorder status, and last updated date.",
  {
    product: z
      .string()
      .min(1)
      .describe("Product ID (e.g. P001) or product name to check stock for"),
  },
  async ({ product }) => {
    const inventory = await readInventory();
    const q = product.toLowerCase().trim();
    const matches = inventory.filter((row) => {
      return (
        row.product_id.toLowerCase() === q ||
        row.product_name.toLowerCase().includes(q)
      );
    });

    if (matches.length === 0) {
      const available = inventory.map((r) => `${r.product_id} (${r.product_name})`).join(", ");
      return {
        content: [
          {
            type: "text",
            text: `No inventory record found for "${product}". Available items: ${available || "none"}.`,
          },
        ],
      };
    }

    const lines = matches.map((row) => {
      const qty = row.quantity;
      let status: string;
      if (qty <= 0) {
        status = "OUT OF STOCK";
      } else if (qty <= row.reorder_level) {
        status = "LOW STOCK (at or below reorder level)";
      } else {
        status = "IN STOCK";
      }
      const reorderNote = qty <= row.reorder_level
        ? `\nReorder needed: quantity (${qty}) is at or below reorder level (${row.reorder_level}).`
        : `\nReorder level: ${row.reorder_level} (stock is healthy).`;
      return [
        `Product: ${row.product_name} (${row.product_id})`,
        `Status: ${status}`,
        `Quantity on hand: ${qty}`,
        `Location: ${row.location}`,
        `Last updated: ${row.last_updated}`,
        reorderNote.trim(),
      ].join("\n");
    });

    return {
      content: [{ type: "text", text: lines.join("\n\n---\n\n") }],
    };
  }
);

// Tool 3: Create a to-do item for the business.
server.tool(
  "create_todo",
  "Create a to-do item for the business (e.g. 'Reorder coffee beans', 'Call supplier'). Saves it to the local to-do list and returns the created item.",
  {
    title: z.string().min(1).describe("Short title for the to-do item"),
    notes: z
      .string()
      .optional()
      .describe("Optional extra details or context for the task"),
    priority: z
      .enum(["low", "medium", "high"])
      .default("medium")
      .describe("Priority level: low, medium, or high (default: medium)"),
  },
  async ({ title, notes, priority }) => {
    const todos = await readTodos();
    const todo: Todo = {
      id: `T${String(todos.length + 1).padStart(3, "0")}-${Date.now().toString(36)}`,
      title: title.trim(),
      notes: notes?.trim() || undefined,
      priority,
      status: "open",
      createdAt: new Date().toISOString(),
    };
    todos.push(todo);
    await writeTodos(todos);

    const lines = [
      "To-do created successfully.",
      "",
      `ID: ${todo.id}`,
      `Title: ${todo.title}`,
      `Priority: ${todo.priority}`,
      `Status: ${todo.status}`,
      `Created: ${todo.createdAt}`,
    ];
    if (todo.notes) {
      lines.push(`Notes: ${todo.notes}`);
    }
    lines.push("", `Total open to-dos: ${todos.filter((t) => t.status === "open").length}`);

    return {
      content: [{ type: "text", text: lines.join("\n") }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Log to stderr so we don't corrupt the stdio MCP transport.
  console.error("smallbiz-mcp-server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error starting smallbiz-mcp-server:", error);
  process.exit(1);
});
