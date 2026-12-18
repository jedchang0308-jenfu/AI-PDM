import { afterEach, expect, it, vi } from 'vitest'
import { agentManagementUrl } from './platformLogout'

afterEach(() => { vi.unstubAllGlobals() })

it('only opens the paired agent manager without forwarding identity or query parameters', () => {
  const origin = 'http://localhost:1020'
  vi.stubGlobal('window', { location: { origin, search: '?app=other&identity=other' } })
  expect(agentManagementUrl()).toBe('http://localhost:1000/ai-connections?app=ai_pdm')
  vi.stubGlobal('window', { location: { origin: origin + '0' } })
  expect(agentManagementUrl()).toBeNull()
})
