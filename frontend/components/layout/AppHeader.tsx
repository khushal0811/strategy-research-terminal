'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { TrendingUp } from 'lucide-react'

const TABS = [
  { href: '/terminal', label: 'Terminal' },
  { href: '/optimizer', label: 'Optimizer' },
]

/** Shared header: the title, the Terminal | Optimizer switch, and page-specific actions. */
export default function AppHeader({ subtitle, actions }: { subtitle: string; actions?: React.ReactNode }) {
  const pathname = usePathname()

  return (
    <header className="h-[53px] shrink-0 border-b border-border bg-card/60 backdrop-blur-md flex items-center px-4 select-none">
      <div className="w-full max-w-[1600px] mx-auto flex items-center justify-between">
        <div className="flex items-center space-x-6">
          <div className="flex items-center space-x-2.5">
            <div className="bg-primary/10 border border-primary/30 p-1 rounded">
              <TrendingUp className="h-4.5 w-4.5 text-primary" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight">Strategy Research Terminal</h1>
              <p className="text-[10px] text-muted-foreground">{subtitle}</p>
            </div>
          </div>

          <nav className="flex items-center space-x-1" aria-label="Sections">
            {TABS.map((tab) => {
              const active = pathname === tab.href
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={
                    'px-3 py-1 rounded text-[11px] font-mono font-bold uppercase tracking-wider transition-all ' +
                    (active
                      ? 'bg-primary/10 border border-primary/30 text-primary'
                      : 'border border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40')
                  }
                >
                  {tab.label}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="flex items-center space-x-3">{actions}</div>
      </div>
    </header>
  )
}
