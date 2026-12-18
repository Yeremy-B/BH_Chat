# BH Chat 2 (rama `version-claude`)

Esta rama es una versión nueva de BH Chat, hecha por Claude a partir de la original. La original sigue intacta en `main`.

**Qué cambia**
- Un solo botón principal: micrófono con el cuadro vacío, parlante cuando hay texto, cuadrado para detener.
- Toca cualquier mensaje para abrir un menú: Escuchar, Mostrar en grande, Copiar, Corregir, Guardar como frase y Borrar (con deshacer).
- **Mostrar en grande**: el texto a pantalla completa, con letra que se ajusta sola, botón Girar (para mostrarlo a quien está al frente) y pantalla siempre encendida.
- Frases rápidas editables, búsqueda en la conversación, tamaño de letra, vibración al dictar, voz, velocidad y tono.
- El botón Atrás de Android cierra menús y paneles en vez de salir de la app.
- Respaldo compatible con la versión anterior; la primera vez trae los mensajes guardados de BH Chat si están en el mismo navegador.

**Instalar el APK de prueba**: en GitHub, pestaña Actions, abre la última ejecución de "APK Android" de la rama `version-claude` y descarga el artefacto `BH-Chat-apk`. Se instala como **BH Chat 2** (`com.bhchat.claude`), al lado de la app original, sin reemplazarla.

---

# 🎙️ BH Chat

> **Dictado y texto a voz**  
> Una aplicación web progresiva (**PWA**) rápida, minimalista y local-first para interactuar con la voz en formato de chat. Dos funciones esenciales sin distracciones: **dictado (voz a texto)** y **texto a voz (síntesis de audio)**.

Diseñada con filosofía **Local-First**, funciona completamente en el dispositivo sin servidores externos ni cuentas de usuario, cuenta con soporte sin conexión a internet y una interfaz inspirada en aplicaciones de mensajería con modo claro y oscuro automático.

---

## ✨ Características Principales

### 🎙️ 1. Dictado por Voz (Voz a Texto)
- **Burbuja de dictado (derecha, color verde)**: Captura las palabras habladas y las añade al hilo con la etiqueta "Dictado" y la hora correspondiente.
- **Burbuja en vivo en tiempo real**: Mientras se habla, una burbuja temporal con un indicador pulsante muestra la transcripción parcial al instante. Al detener el micrófono, se consolida como mensaje definitivo en el historial.
- **Motor anti-duplicación móvil**: Filtro inteligente que resuelve los desfases y fragmentos acumulativos habituales en navegadores móviles (Chrome en Android y Safari en iOS).
- **Control intuitivo**: Botón de micrófono redondo en la barra inferior (verde en espera; rojo con anillo pulsante mientras graba).

### 🔊 2. Texto a Voz (Lectura en Voz Alta)
- **Burbuja de texto a voz (izquierda, blanca con borde)**: Texto redactado en el compositor que se lee en voz alta al enviarse.
- **Lectura inmediata y resaltado activo**: Al pulsar el botón de envío o presionar Enter, el sintetizador reproduce el texto y la burbuja se resalta con un borde de color mientras suena.
- **Pausa y reanudación en un toque**: La lectura en voz alta se puede pausar y reanudar desde el mismo botón de la burbuja (*Escuchar* → *Pausar* → *Continuar*), manteniendo el borde resaltado fijo durante la pausa. Pulsar `Escape` detiene la lectura por completo.
- **Prevención de solapamiento**: Cancela automáticamente cualquier locución previa antes de comenzar una nueva lectura.
- **Botón dedicado**: Botón redondo naranja de parlante en la barra inferior.

### 💬 3. Acciones por Mensaje
Debajo de cada burbuja se muestran su etiqueta, hora (`HH:MM`) y cinco acciones directas:
- **🔊 Escuchar / ⏸ Pausar / ▶ Continuar**: Reproduce, pausa o reanuda la lectura en voz alta de la burbuja (válido tanto para burbujas de texto como de dictados).
- **📋 Copiar**: Copia el texto al portapapeles con confirmación visual interactiva ("✓ Copiado").
- **✏️ Editar**: Corrige el texto en línea (ideal para arreglar un dictado). `Enter` guarda, `Shift+Enter` añade una línea y `Esc` cancela. Los mensajes modificados muestran la marca *"· editado"*.
- **☆ Fijar / ★ Fijada**: Guarda el mensaje como *frase rápida* (ver abajo).
- **🗑️ Borrar**: Elimina el mensaje individual del historial local, con opción de **Deshacer** durante unos segundos.

### ⭐ Frases Rápidas
- Los mensajes fijados aparecen como fichas sobre el compositor. **Un toque** las añade al hilo y las lee en voz alta al instante, sin volver a escribirlas (útil como apoyo de comunicación: "Necesito ayuda", "Gracias", etc.).
- Se pueden quitar con la `×` de cada ficha (también con *Deshacer*). Máximo 24 frases, guardadas en `localStorage`.

### 📅 Separadores por Día y Exportación
- El hilo se agrupa con separadores **Hoy**, **Ayer** o la fecha correspondiente.
- El botón de **exportar** (flecha de descarga en la cabecera) abre el menú nativo de compartir en móviles o descarga un archivo `bh-chat-AAAA-MM-DD.txt` en escritorio.

### ⌨️ Atajos de Teclado
- `Enter`: leer y enviar · `Shift+Enter`: nueva línea · `Esc`: detener lectura · `Ctrl/Cmd+Shift+M`: iniciar o detener el dictado.

### ⚙️ 4. Panel de Ajustes Rápido
Accede mediante el ícono de deslizadores en la cabecera para configurar:
- **Voz**: Selección entre las voces en español disponibles en el sintetizador del dispositivo, con opción *"Automática"*.
- **Velocidad de habla**: Modos Lenta (`0.8x`), Normal (`1.0x`) o Rápida (`1.2x`).
- **Idioma de dictado**: Selector de variante regional (`es-CL` por defecto, más `es-ES`, `es-MX`, `es-US` y `en-US`).
- Las preferencias se memorizan automáticamente en el navegador.

### 🗑️ 5. Vaciar Conversación
- Botón con ícono de papelera en la cabecera que detiene cualquier reproducción o dictado en curso y borra el hilo de mensajes al instante. Si fue un error, el aviso inferior ofrece **Deshacer** durante unos segundos.

### 💾 Respaldo e Importación
- En el panel de ajustes, **Respaldar** guarda los mensajes, los ajustes y las frases rápidas en `bh-chat-respaldo-AAAA-MM-DD.json` (en la app Android, si no hay menú de compartir, el respaldo se copia al portapapeles).
- **Importar respaldo** lee ese archivo, pide confirmación y agrega los mensajes sin duplicarlos (máximo 200). Útil antes de reinstalar el APK.

### 🔒 6. Privacidad y Persistencia Local
- **100% en el dispositivo**: Todos los mensajes (hasta un máximo de 200 en memoria circular) y la configuración se guardan exclusivamente en `localStorage`.
- **Sin cuentas ni dependencias en la nube**: No requiere inicios de sesión ni llamadas a servicios externos.
- **Renderizado seguro**: Todo el contenido se inyecta mediante `textContent` para proteger contra cualquier intento de XSS.

### 📱 7. PWA & Modo Offline
- **Instalable**: Compatible como aplicación de escritorio y móvil en Android e iOS.
- **Service Worker (`bh-chat-v3.5.0`)**: Pre-cachea automáticamente los recursos del shell y los assets generados por el build (`precache-manifest.json`) en la primera visita, permitiendo que la aplicación cargue con todos sus estilos y funcionalidades sin conexión a internet.

### 🎨 8. Diseño Editorial y Accesibilidad
- **Tipografías**: **Bricolage Grotesque** para títulos y **Figtree** para el cuerpo de texto.
- **Modo Claro / Oscuro**: Botón dedicado arriba a la derecha para alternar manualmente entre modo claro y oscuro, con persistencia en `localStorage` y detección automática de la preferencia del sistema (`prefers-color-scheme`).
- **Zonas seguras**: Respeta el área segura (`safe-area-inset`) de dispositivos móviles modernos.
- **Accesibilidad**: Foco visible en controles interactivos, etiquetas `aria-label` descriptivas y soporte completo para `prefers-reduced-motion`.

### 🤖 9. App Android (APK)
- La misma aplicación empaquetada con **Capacitor** como app nativa de Android (`com.bhchat.app`), con todos los archivos dentro del APK: funciona sin conexión.
- Como el WebView de Android no incluye la Web Speech API, `src/native-bridge.js` conecta el dictado y la lectura en voz alta con los **motores nativos del teléfono** (reconocimiento de voz de Google y el sintetizador TTS del sistema). En el navegador ese módulo no hace nada.
- **Descarga**: cada push compila el APK en GitHub Actions y lo publica en *Releases → "BH Chat … — APK Android"* (etiqueta `apk`). Ábrelo desde el teléfono e instálalo (Android pedirá permitir la instalación desde esa fuente).
- **Firma**: sin configuración se genera un APK de depuración, firmado con una clave distinta en cada compilación, por lo que para actualizar hay que desinstalar la versión anterior (se pierden los mensajes guardados). Para actualizar sin desinstalar, añade estos secretos al repositorio y el flujo firmará un APK de release con tu clave: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- **Compilar en tu equipo** (requiere Android Studio / SDK y Java 21): `npm run android:apk` → `android/app/build/outputs/apk/debug/app-debug.apk`, o `npm run android:sync && npm run android:open` para abrirlo en Android Studio.

---

## 📂 Estructura del Proyecto

```text
bh-chat/
├── index.html              # Interfaz de usuario, cabecera, compositor y panel de ajustes
├── vite.config.js          # Configuración de compilación con Vite
├── server.js               # Servidor estático Express para producción
├── src/
│   ├── main.js             # Orquestador del ciclo de vida y registro del Service Worker
│   ├── native-bridge.js    # Dictado y voz nativos en la app Android (Capacitor)
│   ├── state.js            # Estado reactivo global y referencias a elementos DOM
│   ├── chat.js             # Renderizado del hilo, burbuja en vivo y acciones de mensaje
│   ├── dictation.js        # Motor de reconocimiento de voz (Web Speech API)
│   ├── tts.js              # Motor de síntesis de voz (Text-to-Speech) y resaltado activo
│   ├── storage.js          # Persistencia en localStorage con límite de 200 mensajes
│   ├── ui.js               # Compositor autorresizable, teclado, exportación y panel de ajustes
│   ├── phrases.js          # Frases rápidas fijadas (fichas de un toque)
│   ├── theme.js            # Sincronización del tema del sistema con meta theme-color
│   ├── utils.js            # Formato de hora, IDs únicos y algoritmos de ensamblado de audio
│   └── style.css           # Estilos completos, variables CSS, temas y animaciones
├── public/
│   ├── manifest.json       # Manifiesto PWA para instalación
│   ├── sw.js               # Service Worker con estrategia de caché offline
│   ├── icon.svg            # Icono vectorial estándar
│   ├── icon-maskable.svg   # Icono vectorial adaptable (Android)
│   ├── icon-192.png        # Icono PNG 192x192
│   ├── icon-512.png        # Icono PNG 512x512
│   └── apple-touch-icon.png# Icono optimizado para iOS
├── scripts/
│   ├── generate-icons.mjs  # Utilidad opcional para rasterizar iconos PNG
│   └── generate-android-assets.mjs # Iconos y pantallas de inicio de Android
├── android/                # Proyecto nativo Android generado por Capacitor
├── capacitor.config.json   # Configuración de la app Android
├── .github/workflows/android.yml # Compila y publica el APK automáticamente
├── tests/
│   ├── chat.test.js        # Pruebas de utilidades de texto, persistencia y fragmentación TTS
│   ├── dictation.test.js   # Pruebas de dictado, estado vacío y carreras de sesión
│   ├── features.test.js    # Pruebas de frases rápidas, separadores de día y exportación
│   ├── native-bridge.test.js # Pruebas del puente de voz nativo de Android
│   ├── server.test.js      # Pruebas del servidor Express y plugin de precache
│   ├── sw.test.js          # Pruebas de reglas del Service Worker y versión de caché
│   └── tts-pause.test.js   # Pruebas de pausa y reanudación TTS en escritorio y móvil
├── eslint.config.js        # Configuración de ESLint
├── package.json            # Scripts y dependencias del proyecto
├── package-lock.json       # Árbol de dependencias bloqueado
├── LICENSE                 # Licencia MIT
└── README.md               # Documentación técnica
```

---

## 🚀 Requisitos y Configuración

### Prerrequisitos
- **Node.js** 18.0 o superior
- **npm** (el gestor de paquetes oficial del repositorio)

### 1. Clonar el repositorio
```bash
git clone https://github.com/Yeremy-B/BH_Chat.git
cd BH_Chat
```

### 2. Instalar dependencias
```bash
npm install
```

---

## 💻 Ejecución y Pruebas

### Modo Desarrollo (Vite)
Para iniciar el entorno de desarrollo local con recarga rápida:
```bash
npm run dev
```
Accede desde el navegador en `http://localhost:3000`.

### Pruebas Unitarias
Ejecuta la suite nativa de pruebas de Node.js para validar la persistencia y algoritmos de voz:
```bash
npm test
```

### Verificación de Código (Linter)
Valida la sintaxis y buenas prácticas con ESLint:
```bash
npm run lint
```

### Compilación y Servidor de Producción
Para generar los archivos optimizados y servirlos mediante Express:
```bash
# 1. Compilar los archivos estáticos en dist/
npm run build

# 2. Iniciar el servidor
npm start
```
### Scripts Disponibles en `package.json`

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia el servidor de desarrollo Vite en `0.0.0.0:3000`. |
| `npm run build` | Compila la aplicación para producción en `dist/` y genera `precache-manifest.json`. |
| `npm start` | Inicia el servidor Node.js/Express para producción. |
| `npm test` | Ejecuta la suite de pruebas unitarias (`node --test`). |
| `npm run lint` | Valida el código con ESLint (`eslint .`). |
| `npm run preview` | Previsualiza el build de producción con Vite en el puerto 3000. |
| `npm run icons` | Genera los iconos PNG para PWA e iOS a partir de los SVG. |
| `npm run android:apk` | Compila la web, sincroniza Capacitor y genera el APK de depuración. |
| `npm run android:sync` | Compila la web y copia los archivos al proyecto Android. |
| `npm run android:open` | Abre el proyecto Android en Android Studio. |
| `npm run android:assets` | Regenera los iconos y pantallas de inicio de Android. |

## 📄 Licencia

Este proyecto está distribuido bajo la licencia [MIT](LICENSE).
