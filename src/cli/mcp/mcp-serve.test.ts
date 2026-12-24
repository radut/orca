import { expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { RuntimeClient } from '../runtime/client'
import { createOrcaMcpServer } from './mcp-serve'

async function connectReadOnly(client: RuntimeClient) {
  const server = createOrcaMcpServer(
    { list: async () => [], client: async () => client },
    { readOnly: true, version: '0.0.0-test' }
  )
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  const mcp = new Client({ name: 'test-client', version: '1.0.0' })
  await mcp.connect(clientSide)
  return mcp
}

it('offers no tool that changes anything when read-only', async () => {
  const mcp = await connectReadOnly(new RuntimeClient('/mock/orca'))
  const { tools } = await mcp.listTools()
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    'list_agents',
    'list_chats',
    'list_hosts',
    'list_models',
    'list_projects',
    'list_workspaces',
    'read_chat',
    'read_terminal',
    'wait_for_chat',
    'workspace_status'
  ])
  expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true)
})
