/** Datos del BORP compartidos por la web (/borp) y la app (Aiяǝ). */
// Constante que simula el número del ÚLTIMO boletín publicado en el sistema.
export const ULTIMO_BOLETIN_ID = 7;

export interface DecretoReciente {
    id: string;
    seccion: string;
    titulo: string;
    fecha: string;
    organo: string;
}

export const DECRETOS_RECIENTES: DecretoReciente[] = [
    {
        id: "D-2026-08",
        seccion: "I. Disposiciones Generales",
        organo: "Ministerio del Interior",
        titulo: "Real Decreto 12/2026, por el que se aprueba el Reglamento General del Documento Paniense de Identidad (DPI) y los entornos biométricos estatales.",
        fecha: "15/06/2026"
    },
    {
        id: "D-2026-07",
        seccion: "I. Disposiciones Generales",
        organo: "Ministerio de Hacienda y Seguridad Social",
        titulo: "Orden HP/402/2026, por la que se dictan las normas para la emisión de las primeras licencias bancarias destinadas a Laboral Panian Bank.",
        fecha: "15/06/2026"
    },
    {
        id: "D-2026-06",
        seccion: "II. Autoridades y Personal",
        organo: "Jefatura del Estado",
        titulo: "Resolución de nombramiento de personal de ordenanza y gestión de accesos logísticos para las sedes gubernamentales de Virgen de la Vega y Rosario",
        fecha: "15/06/2026"
    },
    {
        id: "D-2026-05",
        seccion: "III. Otras Disposiciones",
        organo: "Ministerio de Cultura y Deportes",
        titulo: "Corrección de errores del expediente regulador de marcas de la entidad deportiva Martini City FC y su escudo oficial unificado.",
        fecha: "15/06/2026"
    }
];
export const pdfBoletin = (n: number) => `/borp/BORP-${n}.pdf`;
