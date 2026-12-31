export function assertOutsideRepository(base: string): void
export function guardRepository(base: string, cwd: string, env: NodeJS.ProcessEnv): (() => void) & { pristine: () => void }
export function assertSourceRepository(cwd: string, env: NodeJS.ProcessEnv): void
