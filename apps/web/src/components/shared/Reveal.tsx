import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

/**
 * One reveal animation for the whole site: a short rise and fade as a section
 * enters the viewport. Keeping it in one place is what makes the marketing pages
 * feel like a single product rather than a collection of effects.
 */
export const Reveal = ({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 18 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: '-90px' }}
    transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    className={className}
  >
    {children}
  </motion.div>
);
