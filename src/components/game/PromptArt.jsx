import { motion } from "framer-motion";

const BLOBS = [
  { tone: "bg-berry", left: "10%", top: "16%", size: "h-4 w-4", delay: 0 },
  { tone: "bg-sunny", left: "82%", top: "24%", size: "h-6 w-6", delay: 0.7 },
  { tone: "bg-minty", left: "18%", top: "76%", size: "h-3 w-3", delay: 1.4 },
  { tone: "bg-ocean", left: "88%", top: "70%", size: "h-4 w-4", delay: 2.1 },
  { tone: "bg-grape", left: "58%", top: "10%", size: "h-3 w-3", delay: 1.1 },
];

export default function PromptArt() {
  return (
    <div className="relative hidden overflow-hidden rounded-3xl border border-ink/10 bg-gradient-to-br from-grape/15 via-white to-sunny/25 lg:flex lg:w-1/2 lg:flex-col lg:justify-center lg:p-10">
      {BLOBS.map((blob) => (
        <motion.span
          key={`${blob.left}-${blob.top}`}
          className={`absolute rounded-full ${blob.tone} ${blob.size} opacity-70`}
          style={{ left: blob.left, top: blob.top }}
          animate={{ y: [0, -16, 0], opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 4.5, delay: blob.delay, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}

      <motion.svg viewBox="0 0 220 80" className="w-full max-w-sm">
        <motion.path
          d="M6 62 C 42 8, 66 76, 100 42 S 160 6, 214 46"
          fill="none"
          stroke="#2C2249"
          strokeWidth="6"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.2 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{
            pathLength: { duration: 2, ease: "easeInOut", repeat: Infinity, repeatDelay: 1.4 },
            opacity: { duration: 0.4 },
          }}
        />
      </motion.svg>

      <h2 className="mt-6 font-display text-2xl font-semibold leading-tight text-ink">
        Give someone something ridiculous to draw.
      </h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink/55">
        Short and silly beats clever - it has to survive being drawn badly.
      </p>
    </div>
  );
}