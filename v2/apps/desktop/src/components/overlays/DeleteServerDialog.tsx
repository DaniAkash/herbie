import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/**
 * The confirm step before a server leaves the library.
 *
 * Worth reading twice because it is not only this row: every agent holding
 * the server loses it from its own config at the same time, and that is the
 * part nobody expects from a panel that looks like a list.
 */
export function DeleteServerDialog({
  name,
  open,
  pending,
  onOpenChange,
  onConfirm,
}: {
  name: string
  open: boolean
  pending: boolean
  onOpenChange: (next: boolean) => void
  onConfirm: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Every agent you switched it on for loses it too. Nothing else about
            those agents changes, and you can add the server again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={onConfirm}
            className="bg-red text-white hover:brightness-95"
          >
            {pending ? 'Removing...' : 'Remove'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
