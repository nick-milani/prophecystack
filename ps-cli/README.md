# prophecystack CLI

Command-line interface for prophecystack - The Integration Fabric for Your Apps.

## Installation

The CLI is not published to npm. Build it from this repo:

```bash
npm install && npm run build && npm link
```

## Quick Start

1. **Get an API Key:**
   - Open Settings in your own instance
   - Navigate to "API Keys" section
   - Click "Create API Key"
   - Copy the key (it's only shown once!)
   - Recommended permissions: `api:*` for full access

2. **Authenticate:**
```bash
proph auth login --api-key prpht_your_key_here
```

3. **Verify authentication:**
```bash
proph auth status
```

4. **Create a prophecy:**
```bash
proph prophecy create --name "My Integration"
```

5. **Start agent mode:**
```bash
proph agent
```

## Commands

### Authentication

- `proph auth login --api-key <key>` - Authenticate with API key (recommended)
- `proph auth status` - Check authentication status
- `proph auth logout` - Clear credentials
- `proph auth set-api-url <url>` - Set API URL (for local dev or custom instances)

**API Key Authentication:**
- Get your API key from Settings → API Keys in the web app
- Keys are workspace-scoped (perfect for teams)
- Keys start with `prpht_` prefix
- Keys are shown only once when created - save it securely!

**Permission Levels:**
- `api:*` - Full access (all endpoints)
- `api:read` - Read-only access
- `api:write` - Write access
- `api:prophecies` - Prophecy management
- `api:integrations` - Integration management
- `api:agent` - Agent access
- `api:runs` - Run monitoring

**For Local Development:**
```bash
proph auth set-api-url http://localhost:3000
proph auth login --api-key YOUR_LOCAL_KEY
```

### Prophecies

- `proph prophecy list` - List all prophecies
- `proph prophecy create` - Create a new prophecy
- `proph prophecy show <id>` - Show prophecy details
- `proph prophecy test <id>` - Test a prophecy execution
- `proph prophecy delete <id>` - Delete a prophecy

### Agent

- `proph agent` - Start interactive agent chat mode
- `proph agent chat` - Same as above

### Integrations

- `proph integration list` - List all integrations
- `proph integration connect <provider>` - Connect an integration

### Runs

- `proph run list` - List prophecy runs
- `proph run show <id>` - Show run details

### Project

- `proph init` - Initialize a prophecystack project
- `proph config` - Show current configuration

## Example Workflow

```bash
# 1. Authenticate
proph auth login --api-key YOUR_KEY

# 2. Initialize project
proph init

# 3. Create a prophecy
proph prophecy create --name "Stripe to Notion Sync"

# 4. Use agent to build it
proph agent --prophecy <prophecy-id>
# Then in agent: "Add a step that fetches Stripe subscriptions"

# 5. Test the prophecy
proph prophecy test <prophecy-id>

# 6. Check runs
proph run list --prophecy <prophecy-id>
```

## Configuration

Config is stored in `~/.prophecystack/config.json`.

**Set API URL:**
```bash
proph auth set-api-url https://your-instance.com
```

**View configuration:**
```bash
proph config
```

## API Keys for Teams

API keys are **workspace-scoped**, making them perfect for teams:

- **Shared keys**: One key can be used by all team members
- **CI/CD friendly**: Perfect for automation and deployments
- **Workspace isolation**: Keys can't access other workspaces
- **Audit trail**: Track who created each key

**Best Practices:**
- Create separate keys per use case (Production CI/CD, Staging, Developer CLI)
- Set expiration dates (90 days for production, 30 days for staging)
- Use granular permissions (don't give `api:*` unless needed)
- Rotate keys regularly

**Example team setup:**
```
Workspace: "Engineering"
├── API Key: "Production CI/CD" (api:*, expires in 90 days)
├── API Key: "Developer CLI" (api:read, api:write)
└── API Key: "Monitoring" (api:read, api:runs)
```

## Environment Variables

- `PROPHECYSTACK_API_URL` - API base URL (default: http://localhost:3000)

## Troubleshooting

**"Authentication required"**
- Make sure you ran `proph auth login --api-key YOUR_KEY`
- Verify your key is correct (starts with `prpht_`)

**"Insufficient permissions"**
- Check your API key's permissions in Settings → API Keys
- Create a new key with appropriate permissions if needed

**"Cannot connect to..."**
- Check your API URL: `proph config`
- For local dev: `proph auth set-api-url http://localhost:3000`
- Ensure the server is running

