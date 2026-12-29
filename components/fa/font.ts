import { Inter } from 'next/font/google'

const inter = Inter({ subsets: ['latin'], variable: '--font-fa', display: 'swap' })

/** The Future Accelerator's typeface. Put `faFont` on the same element as `fa-theme`. */
export const faFont = inter.variable
