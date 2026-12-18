declare module "pdfjs-dist/build/pdf.min.mjs" {
  // Minimal module declaration for dynamic browser import of PDF.js
  const pdfjs: any;
  export default pdfjs;
  export const GlobalWorkerOptions: any;
  export const getDocument: any;
}
