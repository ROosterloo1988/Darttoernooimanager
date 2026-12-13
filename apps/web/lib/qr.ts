import "server-only";
import QRCode from "qrcode";

/** QR-code als SVG-tekst (zwart op wit, goed te printen en te scannen). */
export async function qrSvg(tekst: string): Promise<string> {
  return QRCode.toString(tekst, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
}
