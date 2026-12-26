import { useState } from 'react'
import { Card, ClassicLink, EmptyState, PageHeader, RecordList } from '../components/ui'
import { useClassicData } from '../data/useClassicData'
import type { Module } from '../modules'

const PAGE_SIZE = 20

export function ModulePage({ module }: { module: Module }) {
  const result = useClassicData()
  const [shown, setShown] = useState(PAGE_SIZE)
  const records = result.status === 'ready' ? module.records(result.data) : []
  return (
    <>
      <PageHeader title={module.label} summary={module.summary} action={<ClassicLink primary>Add or edit in classic app</ClassicLink>} />
      {records.length ? (
        <Card title={module.id === 'tasks' ? 'All tasks' : 'History'} aside={<span className="muted">{`${records.length} ${records.length === 1 ? 'entry' : 'entries'}`}</span>}>
          <RecordList records={records.slice(0, shown)} />
          {records.length > shown && (
            <button className="button" type="button" onClick={() => setShown(shown + PAGE_SIZE)}>
              Show more
            </button>
          )}
        </Card>
      ) : (
        <EmptyState icon={module.icon} title={result.status === 'unreadable' ? 'Saved data could not be read' : `No ${module.label.toLowerCase()} entries yet`}>
          {result.status === 'unreadable' ? 'Open the classic app to download the original data or import a backup.' : 'Entries you save in the classic app appear here.'}
        </EmptyState>
      )}
    </>
  )
}
