import { HFLoader } from '@/components/hf-loader'

/** Shown by Next.js while any page on the site is loading; replaced by the page once it is ready. */
export default function Loading() {
  return <HFLoader fullscreen context="page" size="lg" />
}
