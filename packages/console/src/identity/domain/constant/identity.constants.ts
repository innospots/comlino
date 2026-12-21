export const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Default lifetime for administrator-reset temporary passwords (7 days). */
export const TEMPORARY_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000
