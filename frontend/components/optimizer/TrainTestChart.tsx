'use client'

import React, { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useOptimizerStore } from '@/store/optimizerStore'
import { objectiveLabel } from '@/constants/objectives'
import { fmtObjective } from '@/lib/format'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Train vs test objective per fold. The gap between the two bars is the overfitting. */
export default function TrainTestChart() {
  const { folds, objective, summary, selectFold } = useOptimizerStore()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  if (!mounted || folds.length === 0) return null
  const name = objectiveLabel(summary?.objective ?? objective)
  const data = folds.map((f) => ({
    fold: `Fold ${f.fold}`,
    foldNumber: f.fold,
    train: f.train_objective,
    test: f.test_objective,
  }))

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-lg font-bold">Train versus test</CardTitle>
        <CardDescription>
          {name} on the window the parameters were chosen on, against the window they never saw. A test bar far
          below its train bar means the parameters were fitted to noise.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="w-full h-[240px]">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart
              data={data}
              margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              onClick={(e: any) => {
                const n = e?.activePayload?.[0]?.payload?.foldNumber
                if (n) selectFold(n)
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--muted)" />
              <XAxis dataKey="fold" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }} />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Tooltip
                cursor={{ fill: 'var(--muted)', opacity: 0.2 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null
                  const p = payload[0].payload
                  return (
                    <div className="bg-popover border border-border p-2.5 rounded-lg shadow-md text-xs text-popover-foreground space-y-0.5">
                      <p className="font-semibold text-muted-foreground mb-1">{label}</p>
                      <p className="flex justify-between space-x-4"><span>Train</span><span className="font-bold">{fmtObjective(p.train)}</span></p>
                      <p className="flex justify-between space-x-4"><span>Test</span><span className="font-bold">{fmtObjective(p.test)}</span></p>
                    </div>
                  )
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="train" name="Train (in-sample)" fill="var(--muted-foreground)" fillOpacity={0.45} radius={[2, 2, 0, 0]} />
              <Bar dataKey="test" name="Test (out-of-sample)" fill="var(--primary)" fillOpacity={0.9} radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
