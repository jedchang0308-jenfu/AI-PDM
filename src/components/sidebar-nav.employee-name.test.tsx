// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost:1020/"}
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
const state=vi.hoisted(()=>({user:{display_name:'Win',employee_name:'張仕杰'} as {display_name:string;employee_name:string|null;email?:string}, fetch:vi.fn()}))
vi.mock('next/navigation',()=>({usePathname:()=> '/',useRouter:()=>({push:vi.fn(),refresh:vi.fn()})}))
vi.mock('next/link',()=>({default:({children,prefetch:_prefetch,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement>&{prefetch?:boolean})=><a {...props}>{children}</a>}))
vi.mock('@/components/pdm-permission-provider',()=>({usePdmPermissions:()=>({state:{kind:'ready',projection:{pages:{},actions:{}}}})}))
vi.mock('@/lib/pdm-permission-client',()=>({pdmPermissionFetch:(...args:unknown[])=>state.fetch(...args),invalidatePdmPermissions:vi.fn(),subscribePdmPermissionInvalidation:()=>()=>{}}))
vi.mock('@/lib/pdm-current-user-client',()=>({
  fetchCurrentPdmUser:()=>state.fetch('/api/auth/me'),
  fetchPendingPdmApprovalCount:()=>state.fetch('/api/approvals/inbox?view=count'),
  clearPendingPdmApprovalCount:vi.fn()
}))
import { SidebarNav } from './sidebar-nav'
afterEach(()=>{vi.clearAllMocks();document.body.innerHTML='';window.localStorage.clear()})
describe('DEV-127 normal sidebar signed-in name',()=>{
  it.each([
    [{display_name:'Win',employee_name:'張仕杰',email:'test@example.test'},'張仕杰'],
    [{display_name:'App alias',employee_name:null,email:'test@example.test'},'test@example.test'],
    [{display_name:'App alias',employee_name:null},'App alias'],
    [{display_name:'',employee_name:'Invalid name'},'員工'],
  ])('renders the selected person display name',async(user,expected)=>{
    state.user=user
    state.fetch.mockImplementation(async(url:string)=>({ok:true,json:async()=>url==='/api/auth/me'?{user:state.user}:null}))
    const container=document.createElement('div');document.body.appendChild(container)
    const root=createRoot(container)
    await act(async()=>{root.render(<React.StrictMode><SidebarNav/></React.StrictMode>);await Promise.resolve()})
    expect(state.fetch.mock.calls.filter(([url])=>url==="/api/production-slice/status")).toHaveLength(1)
    const agent=container.querySelector('a[aria-label="管理我的 AI 代理人"]')
    expect(agent?.getAttribute('href')).toBe('http://localhost:1000/ai-connections?app=ai_pdm')
    expect(agent?.getAttribute('rel')).toBe('noopener noreferrer')
    const pet=container.querySelector('.jf-agent iframe')
    expect(pet?.getAttribute('src')).toBe('http://localhost:1000/ai-connections/pet?app=ai_pdm')
    expect(pet?.getAttribute('referrerpolicy')).toBe('origin')
    expect(pet?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin')
    expect(pet?.getAttribute('aria-hidden')).toBe('true')
    const trigger=container.querySelector<HTMLButtonElement>('.jf-account')!
    expect(trigger.querySelector('.jf-name')?.textContent).toBe(expected)
    await act(async()=>trigger.click())
    expect(document.querySelector('.jf-pop')?.textContent).toContain('登出')
    expect(document.querySelector('.jf-pop iframe')).toBeNull()
    await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})))
    expect(document.activeElement).toBe(trigger)
    await act(async()=>root.unmount())
  })
})
