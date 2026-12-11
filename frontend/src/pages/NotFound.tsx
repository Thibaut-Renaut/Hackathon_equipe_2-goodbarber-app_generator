import { Link } from 'react-router-dom'
import { EmptyState } from '../components/ui/EmptyState'

export default function NotFoundPage() {
  return (
    <EmptyState
      title="Page introuvable"
      description="Cette adresse ne correspond à aucun écran du Studio."
      action={
        <Link to="/studio" className="text-accent underline underline-offset-2">
          Revenir au Studio
        </Link>
      }
    />
  )
}
