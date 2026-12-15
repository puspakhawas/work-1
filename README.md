# smallbiz-mcp-server

A small-business [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server that gives an AI assistant three practical tools for day-to-day shop operations:

- **`lookup_product`** — look up a product in the catalog by name, ID, or category.
- **`check_stock`** — check current stock for a product from an inventory CSV (quantity, location, reorder status).
- **`create_todo`** — create a to-do item (e.g. "Reorder coffee beans") and save it to a local list.

It runs locally over **stdio** using the official `@modelcontextprotocol/sdk`, with simple file-based data (JSON/CSV) so it works out of the box with no database.

## Project structure

```
smallbiz-mcp-server/
├── data/
│   ├── products.json     # Product catalog (used by lookup_product)
│   ├── inventory.csv     # Stock levels (used by check_stock)
│   └── todos.json        # Saved to-dos (written by create_todo)
├── src/
│   └── index.ts          # MCP server and tool definitions
├── package.json
├── tsconfig.json
└── README.md
```

## Prerequisites

- [Node.js](https://nodejs.org/) **18 or newer** (tested with Node 26)
- npm (comes with Node.js)

Check your versions:

```bash
node --version
npm --version
```

## Setup

1. **Clone the repository** (or download/copy this folder):

   ```bash
   git clone <YOUR_REPO_URL>.git
   cd smallbiz-mcp-server
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Build the server:**

   ```bash
   npm run build
   ```

   This compiles TypeScript from `src/` into `dist/`.

## Running the server

The server communicates over stdio (it is meant to be launched by an MCP client, not typed into directly).

To start it manually (useful for a smoke check — it will wait for MCP messages on stdin):

```bash
npm start
# or equivalently:
node dist/index.js
```

For development (runs TypeScript directly, no build step):

```bash
npm run dev
```

## Connecting to an MCP client

Add the server to your MCP client's configuration. Below are examples for common clients. Replace `/absolute/path/to/smallbiz-mcp-server` with the real path to this folder on your machine.

### Claude Desktop

Edit your Claude Desktop config file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "smallbiz": {
      "command": "node",
      "args": ["/absolute/path/to/smallbiz-mcp-server/dist/index.js"]
    }
  }
}
```

Then fully restart Claude Desktop. The `smallbiz` tools should appear in the tools menu.

### OpenCode

Add to your `opencode.json` (project or global config):

```json
{
  "mcp": {
    "smallbiz": {
      "type": "local",
      "command": ["node", "/absolute/path/to/smallbiz-mcp-server/dist/index.js"]
    }
  }
}
```

### Generic stdio MCP client

Any MCP-compatible client that supports stdio can launch it with:

- **Command:** `node`
- **Args:** `["/absolute/path/to/smallbiz-mcp-server/dist/index.js"]`
- **Transport:** stdio

## Tools

### 1. `lookup_product`

Look up a product in the catalog.

- **Input:**
  - `query` (string, required): a product name, product ID (e.g. `P001`), or category (e.g. `Beverages`).
- **Returns:** matching product(s) with ID, name, category, price, unit, and description.
- **Data source:** `data/products.json`

**Example prompts:**
- "Look up the product P001"
- "Find products in the Beverages category"
- "Do we sell mugs?"

### 2. `check_stock`

Check current inventory for a product.

- **Input:**
  - `product` (string, required): a product ID (e.g. `P003`) or product name.
- **Returns:** quantity on hand, location, last-updated date, and a clear status (`IN STOCK`, `LOW STOCK`, or `OUT OF STOCK`) with a reorder note when stock is at/below the reorder level.
- **Data source:** `data/inventory.csv`

**Example prompts:**
- "Check stock for Green Tea"
- "How many ceramic mugs do we have?"
- "Is P003 in stock?"

### 3. `create_todo`

Create a to-do item for the business.

- **Input:**
  - `title` (string, required): short task title.
  - `notes` (string, optional): extra details.
  - `priority` (`low` | `medium` | `high`, optional, default `medium`).
- **Returns:** the created to-do (ID, title, priority, status, timestamp) and the total number of open to-dos.
- **Data source:** `data/todos.json` (created/appended automatically)

**Example prompts:**
- "Create a to-do to reorder green tea, high priority"
- "Add a task: call the candle supplier tomorrow"

## Customizing the data

The sample data represents a small coffee-and-gifts shop. To adapt it to your business:

- Edit `data/products.json` to match your catalog (keep the `id`, `name`, `category`, `price`, `unit`, `description` fields).
- Edit `data/inventory.csv` to match your stock. Keep the header row:
  ```
  product_id,product_name,quantity,reorder_level,location,last_updated
  ```
- `data/todos.json` starts empty (`[]`) and is managed by the `create_todo` tool. You can also pre-seed it with your own tasks.

After changing data files, no rebuild is needed (the server reads them at call time). If you change `src/index.ts`, run `npm run build` again.

## Development notes

- **Transport:** stdio. The server logs startup/errors to stderr so it never corrupts the MCP protocol on stdout.
- **Validation:** tool inputs are validated with `zod`.
- **No database:** file-based storage keeps setup simple. For concurrent/multi-user use, swap the data layer for a real database.

## License

MIT
