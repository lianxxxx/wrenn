import { Button } from '../components/Button'

// Where videos go, e.g. C:\Users\Lian\Videos\Wrenn
export function OutputFolder({ outputFolder }: { outputFolder: string }) {
  return (
    <div>
      <div className="text-[0.9375rem] font-semibold text-navy">Save videos to</div>
      <div className="mt-sm flex items-center gap-md">
        <p className="min-w-0 flex-1 truncate rounded-sm border-2 border-line bg-card px-md py-[10px] text-navy">
          {outputFolder}
        </p>
        {/* A folder picker comes later */}
        <Button variant="ghost" disabled aria-describedby="change-folder-hint">
          Change
        </Button>
      </div>
      <p id="change-folder-hint" className="mt-xs text-[0.8125rem] font-medium text-navy-body">
        Picking another folder is coming soon.
      </p>
    </div>
  )
}
