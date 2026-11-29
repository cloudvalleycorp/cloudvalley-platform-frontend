// D124: la autoría de una cuenta borrada se muestra como "Persona eliminada". El servidor deja vacíos sus correos y nombres: nunca un hueco.
export const DELETED_PERSON = "Persona eliminada";
export const personLabel = (value: string | null | undefined): string => value?.trim() || DELETED_PERSON;
