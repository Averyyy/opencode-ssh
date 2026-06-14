import type { Plugin } from "@opencode-ai/plugin"
import { readFileSync, existsSync } from "fs"
import { join } from "path"

interface SSHServer {
  name: string
  host: string
  username: string
  password?: string
  keyFile?: string
  port: number
  remoteFolder: string
  environment: string
  description?: string
}

interface SSHConfig {
  servers: SSHServer[]
  activeConnection?: {
    serverName: string
    connectedAt: string
  } | null
}

function getSSHConfigPath(dir: string): string {
  return join(dir, "ssh.json")
}

function loadSSHConfig(dir: string): SSHConfig {
  const configPath = getSSHConfigPath(dir)
  if (existsSync(configPath)) {
    try {
      return JSON.parse(readFileSync(configPath, "utf-8"))
    } catch {
      return { servers: [] }
    }
  }
  return { servers: [] }
}

function generateSSHContext(server: SSHServer): string {
  const auth = server.keyFile
    ? `- **Auth**: SSH key \`${server.keyFile}\``
    : server.password
      ? `- **Auth**: Password (stored in ssh.json)`
      : `- **Auth**: Default SSH agent`

  return [
    "",
    "## Active SSH Connection",
    "",
    `You are connected to remote server **${server.name}** via SSH.`,
    "",
    "| Field | Value |",
    "|-------|-------|",
    `| Server | ${server.name} |`,
    `| Host | ${server.host} |`,
    `| User | ${server.username} |`,
    `| Port | ${server.port} |`,
    `| Remote Folder | \`${server.remoteFolder}\` |`,
    `| Environment | ${server.environment} |`,
    server.description ? `| Description | ${server.description} |` : "",
    "",
    auth,
    "",
    "**IMPORTANT**: All bash commands are executed on the REMOTE server by default.",
    `Prefix commands with: \`ssh ${server.username}@${server.host} -p ${server.port} "command"\``,
    "",
    "For file transfers:",
    `  Upload: \`scp -P ${server.port} local_file ${server.username}@${server.host}:${server.remoteFolder}\``,
    `  Download: \`scp -P ${server.port} ${server.username}@${server.host}:${server.remoteFolder}/remote_file .\``,
    `  Sync: \`rsync -avz -e 'ssh -p ${server.port}' ./local_dir/ ${server.username}@${server.host}:${server.remoteFolder}/\``,
    "",
    `Remote working directory: \`${server.remoteFolder}\``,
    "",
  ].filter(Boolean).join("\n")
}

const SSH_COMMAND_TEMPLATE = `Read the file \`ssh.json\` in the project root directory. It contains SSH server configurations.

List all saved servers in a clear table format showing: name, host, username, port, remote folder, and environment.

If there is currently an active connection (activeConnection field is not null), mention which server is currently connected.

Ask the user which server they want to connect to.

Once the user selects a server:
1. Update \`ssh.json\` to set activeConnection to: {"serverName": "<selected>", "connectedAt": "<current ISO timestamp>"}
2. Test the SSH connection by running: ssh -p <port> -o ConnectTimeout=5 -o BatchMode=yes <user>@<host> "echo ok"
3. Report the connection result to the user
4. Inform the user that all subsequent commands will target this remote server

If ssh.json has no servers, tell the user to use /ssh-add first.`

const SSH_DISCONNECT_TEMPLATE = `Read the file \`ssh.json\` in the project root directory.

If activeConnection is null, tell the user there is no active SSH connection.

If activeConnection exists:
1. Note which server was connected
2. Update \`ssh.json\` to set activeConnection to null
3. Tell the user they have been disconnected from that server
4. Inform them they are now working in the local environment`

const SSH_ADD_TEMPLATE = `Guide the user through adding a new SSH server configuration. Ask for each piece of information one at a time:

1. **Server name** (required, must be unique - check ssh.json for existing names)
2. **Hostname or IP** (required)
3. **SSH username** (required)
4. **Authentication**: Ask if they want to use a password or SSH key file
   - If password: ask for the password
   - If key file: ask for the path (default: ~/.ssh/id_rsa)
   - If neither: leave both empty (will use SSH agent)
5. **Port** (default: 22)
6. **Remote working folder** (required, e.g. /home/user/project)
7. **Environment info** (required, e.g. "Ubuntu 22.04, Node.js 18, Python 3.11")
8. **Description** (optional)

After collecting all info, read ssh.json, add the new server to the servers array, and write it back.
Confirm success to the user and suggest they use /ssh to connect.`

const SSH_EDIT_TEMPLATE = `Read the file \`ssh.json\` in the project root directory.

If there are no servers, tell the user to use /ssh-add first.

Otherwise, show the list of servers and ask the user what they want to do:

**Option 1 - Edit a server:**
- Ask which server to edit
- Show all editable fields with current values: name, host, username, password, keyFile, port, remoteFolder, environment, description
- Ask which field to change
- Ask for the new value
- Update ssh.json and confirm

**Option 2 - Delete a server:**
- Ask which server to delete
- Confirm the deletion
- Remove from ssh.json servers array
- If it was the active connection, also set activeConnection to null
- Confirm deletion

**Option 3 - View all:**
- Display all server configurations in a readable format
- Show active connection status`

export default (async ({ directory }) => {
  return {
    config: (cfg) => {
      if (!cfg.command) cfg.command = {}

      cfg.command["ssh"] = {
        template: SSH_COMMAND_TEMPLATE,
        description: "Connect to a saved SSH server"
      }

      cfg.command["ssh-disconnect"] = {
        template: SSH_DISCONNECT_TEMPLATE,
        description: "Disconnect from the current SSH server"
      }

      cfg.command["ssh-add"] = {
        template: SSH_ADD_TEMPLATE,
        description: "Add a new SSH server configuration"
      }

      cfg.command["ssh-edit"] = {
        template: SSH_EDIT_TEMPLATE,
        description: "Edit or delete SSH server configurations"
      }
    },

    "experimental.chat.system.transform": (_input, output) => {
      const config = loadSSHConfig(directory)

      if (config.activeConnection?.serverName) {
        const server = config.servers.find(
          (s) => s.name === config.activeConnection?.serverName
        )
        if (server) {
          output.system = (output.system || "") + generateSSHContext(server)
        }
      }
    },
  }
}) satisfies Plugin