/**
 * Convierte un string ISO (UTC) de base de datos al formato local
 * requerido por <input type="datetime-local" /> ("YYYY-MM-DDTHH:mm").
 */
export function toLocalDateTimeInputValue(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Convierte el valor de <input type="datetime-local" /> (hora local)
 * a ISO string UTC para persistencia en base de datos.
 */
export function toIsoStringFromLocalInput(
  localValue?: string | null,
): string | null {
  const trimmed = localValue?.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/**
 * Formatea una fecha ISO UTC en texto legible en zona horaria local.
 */
export function formatMatchDateTimeLabel(isoString?: string | null): string {
  if (!isoString) return 'Sin programar';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Sin programar';
  return date.toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
