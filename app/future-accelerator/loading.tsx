import { faFont } from '@/components/fa/font'
import { HFLoader } from '@/components/hf-loader'

// The site's loading screen, in the agent's colours (see app/fa-theme.css).
export default function Loading() {
  return <div className={`${faFont} fa-theme`}><HFLoader fullscreen context="page" size="lg" /></div>
}
