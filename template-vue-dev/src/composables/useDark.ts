export const isDark = useDark({ storageKey: 'vueuse-color-scheme' })
export const toggleDark = useToggle(isDark)
