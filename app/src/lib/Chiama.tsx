export const Chiama = ({ telefono }: { telefono: string | null }) =>
  telefono ? <a className="b sec" style={{ marginTop: 8 }} href={`tel:${telefono.replace(/[^\d+]/g, '')}`}>Chiama {telefono}</a> : null;
