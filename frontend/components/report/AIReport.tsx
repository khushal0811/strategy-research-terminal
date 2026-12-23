'use client'

import React, { useState } from 'react'
import { useTerminalStore } from '@/store/terminalStore'
import { useAuthStore } from '@/store/authStore'
import { generateAiReport } from '@/llm/reportGenerator'
import { GroqProvider } from '@/llm/providers'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Loader2, Sparkles, FileText } from 'lucide-react'
import { toast } from 'sonner'

export default function AIReport() {
  const { metrics, report, setReport, llmApiKey, status, dbRunId, runContext } = useTerminalStore()
  const [isLoading, setIsLoading] = useState(false)

  if (status !== 'complete' || !metrics) {
    return null
  }

  const handleGenerateReport = async () => {
    setIsLoading(true)
    try {
      const provider = new GroqProvider(llmApiKey)
      const mdReport = await generateAiReport(metrics, provider, runContext)
      setReport(mdReport)
      toast.success('AI Performance Report generated successfully!')

      // Auto-save to database if authenticated and dbRunId is available
      const token = useAuthStore.getState().accessToken
      if (token && dbRunId) {
        const { saveReport } = await import('@/hooks/useRuns')
        await saveReport(token, dbRunId, mdReport)
        toast.success('AI Report saved to history.')
      }
    } catch (error: any) {
      console.error('Failed to generate report:', error)
      toast.error(error.message || 'Failed to generate performance report.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div className="space-y-1">
          <CardTitle className="text-xl font-bold flex items-center space-x-2">
            <FileText className="h-5 w-5 text-primary" />
            <span>AI Performance Report</span>
          </CardTitle>
          <CardDescription>
            Generate an automated quantitative analysis and review of backtest execution.
          </CardDescription>
        </div>
        {!report && (
          <Button
            onClick={handleGenerateReport}
            disabled={isLoading}
            className="font-semibold text-xs h-9 flex items-center shadow-sm"
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Generating Report...
              </>
            ) : (
              <>
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                Generate AI Report
              </>
            )}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {report ? (
          <div className="border rounded-lg bg-card p-6 shadow-xs">
            {/* remark-gfm so tables, strikethrough and task lists render. Reports saved before the
                prompt banned tables can still contain tables. */}
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => <h2 className="text-base font-bold mt-5 mb-2 first:mt-0 text-foreground">{children}</h2>,
                h2: ({ children }) => (
                  <h3 className="text-[11px] font-mono font-bold uppercase tracking-widest mt-6 mb-2 first:mt-0 pb-1.5 border-b border-border/60 text-foreground">
                    {children}
                  </h3>
                ),
                h3: ({ children }) => <h4 className="text-sm font-semibold mt-4 mb-1.5 text-foreground">{children}</h4>,
                p: ({ children }) => <p className="text-[13px] leading-relaxed text-muted-foreground mb-3">{children}</p>,
                strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
                em: ({ children }) => <em className="italic text-foreground/80">{children}</em>,
                ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1.5 text-[13px] leading-relaxed text-muted-foreground marker:text-primary/60">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">{children}</ol>,
                li: ({ children }) => <li>{children}</li>,
                hr: () => <hr className="my-5 border-border/60" />,
                a: ({ children, href }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
                    {children}
                  </a>
                ),
                code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 text-[12px] text-foreground">{children}</code>,
                blockquote: ({ children }) => (
                  <blockquote className="border-l-2 border-primary/40 bg-muted/30 pl-4 py-2 my-3 rounded-r text-[13px]">
                    {children}
                  </blockquote>
                ),
                table: ({ children }) => (
                  <div className="my-3 overflow-x-auto rounded border border-border/60">
                    <table className="w-full border-collapse text-left text-[12px]">{children}</table>
                  </div>
                ),
                thead: ({ children }) => <thead className="bg-muted/40">{children}</thead>,
                th: ({ children }) => (
                  <th className="px-3 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60">
                    {children}
                  </th>
                ),
                td: ({ children }) => <td className="px-3 py-1.5 text-foreground/90 border-b border-border/40 align-top">{children}</td>,
              }}
            >
              {report}
            </ReactMarkdown>
            <div className="flex justify-end pt-4 border-t mt-6">
              <Button variant="outline" size="sm" onClick={() => setReport('')} className="text-xs">
                Clear Report
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-lg bg-muted/10">
            <p>No report generated yet.</p>
            <p className="text-xs mt-1">Click &quot;Generate AI Report&quot; for a short written review of this run. It only uses this run&apos;s settings and numbers.</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
