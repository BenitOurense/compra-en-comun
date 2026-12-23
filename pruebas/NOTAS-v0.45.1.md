# Market Stats · añadir tickets de forma más sencilla
- Menú inicial con cuatro tarjetas grandes: Descargar de las aplicaciones, Hacer foto, Subir PDF o foto, Más opciones.
- Selector de Gadis Plus, Eroski, Carrefour, DIA y Lidl. Conexión automática explícitamente pendiente, sin recoger credenciales. Gadis Plus y Eroski quedan grises y deshabilitados; Carrefour, DIA y Lidl tienen entrada manual y subida del justificante, con nombre preseleccionado. Gadis y Eroski siguen disponibles al introducir cualquier ticket.
- Hacer foto abre el selector de cámara del móvil (captura trasera). Subir PDF/foto abre el selector de archivos. Tras elegir se muestra imagen o enlace al PDF y formulario editable; sin OCR automático.
- Entrada manual, JSON y texto copiado en Más opciones. Conserva las estadísticas y el aislamiento por cuenta de v0.45.0.
- Verificado: 184 pruebas, DOM y navegador Chromium móvil con viewport iPhone 13: selector de cámara trasera, archivo PDF e imagen, previsualización, botones pendientes deshabilitados y navegación atrás. La apertura física de la cámara depende del móvil y no se probó en Android real.
