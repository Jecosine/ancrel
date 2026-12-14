'use client'

import { useState } from 'react'
import { CodeBlock, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ancrel/ui'
import { cssVar, type TokenIndexEntry } from '@ancrel/tokens'

export function Specimens({ rulers, motions }: { rulers: TokenIndexEntry[]; motions: TokenIndexEntry[] }) {
  const [end, setEnd] = useState(false)
  return <><section className="ac-token-specimen"><h2>Typography</h2>
    <p className="ac-token-type"><span lang="zh-Hans">构建日志与版本记录</span><br />Build notes and release history</p>
    <Table aria-label="Tabular numerals"><TableHeader><TableRow><TableHead>Run</TableHead><TableHead numeric>Elapsed</TableHead></TableRow></TableHeader>
      <TableBody>{['00:11:17', '00:28:49'].map((time, i) => <TableRow key={time}><TableCell>Build {i + 1}</TableCell>
        <TableCell numeric>{time}</TableCell></TableRow>)}</TableBody></Table>
    <CodeBlock code="const panel = cssVar('sys.surface.panel')" language="ts" /></section>
    <section><h2>Spacing &amp; row height</h2>
      <div className="ac-token-rulers">{rulers.map(({ path, cssVar: name }) =>
        <div key={path}><code>{path}</code><span aria-hidden="true" style={{ inlineSize: 'var(' + name + ')' }} /></div>)}</div>
    </section><section><h2>Motion</h2>
      <Button onClick={() => setEnd(!end)} aria-pressed={end}>Play motion</Button>
      <div className="ac-token-motion" data-end={end}>{motions.map(entry => <div key={entry.path}>
        <span>{entry.path.split('.').pop()} <span className="ac-token-duration">{entry.values['dark/comfortable']}</span>
          <span className="ac-token-reduced">0ms · reduced motion</span></span>
        <div className="ac-token-track"><span style={{ transitionDuration: 'var(' + entry.cssVar + ')',
          transitionTimingFunction: cssVar('sys.motion.easing') }} /></div>
      </div>)}</div></section></>
}
