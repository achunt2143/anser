/** What this phone has. Anser's own word for it, which the interfaces of Firefox OS had none for. */
export const has = (part: string): unknown => (window as unknown as { __rheaCompat?: { device(part: string): unknown } }).__rheaCompat?.device(part);

export const hasLightSensor = (): boolean => ((has('sensors') as string[] | undefined) ?? []).includes('light');
