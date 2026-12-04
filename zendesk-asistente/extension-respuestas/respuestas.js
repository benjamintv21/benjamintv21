// Catálogo de respuestas comunes, sacado del análisis de 1144 conversaciones
// (analisis/respuestas_comunes.csv). Se escriben en castellano: Zendesk las
// traduce al idioma del cliente.
//
// Cada respuesta:
//   categoria  agrupación en el panel
//   texto      lo que se escribe en la caja. Variables: {nombre} (nombre del
//              cliente) y {ticket} (número del ticket)
//   claves     palabras o expresiones (en cualquier idioma, sin tildes) que, si
//              aparecen en los últimos mensajes del cliente, la sugieren.
//              Se busca la palabra completa; con * al final vale como prefijo
//              (p. ej. 'desconect*' encuentra "desconectado", "desconectó").
//   video      (opcional) nombre de un vídeo de videos.js: su enlace se añade
//              al final del texto
//   alias      (opcional) cómo aparece esta misma respuesta en otros idiomas o
//              redacciones; sirve para reconocerla en el historial.
//
// Para añadir una respuesta, copia un bloque y cambia los campos.

const SALUDO = ['hola', 'buenos dias', 'buenas', 'hello', 'hi', 'good morning', 'good afternoon',
  'ciao', 'buongiorno', 'buonasera', 'salve', 'bonjour', 'bonsoir', 'ola', 'bom dia', 'boa tarde'];
const NO_FUNCIONA = ['no funciona', 'not working', "doesn't work", 'does not work', 'not work', 'non funziona',
  'ne fonctionne', 'ne marche', 'nao funciona', 'problema', 'problem', 'probleme', 'error', 'errore',
  'erreur', 'erro', 'fallo', 'falla', 'issue', 'guasto', 'panne', 'defeito', 'roto', 'broken', 'rotto', 'casse'];
const LICENCIA = ['licencia', 'license', 'licence', 'licenza', 'licenca', 'activar', 'activate', 'attivare',
  'activer', 'ativar', 'validar', 'validate'];
const MCI = ['mci', 'modulo', 'module', 'luz', 'luces', 'light', 'led', 'rojo', 'red', 'rosso', 'rouge',
  'vermelho', 'parpadea', 'blink', 'lampeggia', 'clignote', 'pisca', 'no enciende', "won't turn on",
  'non si accende', "ne s'allume", 'nao liga', 'bateria', 'battery', 'batteria', 'batterie'];
const APP = ['app', 'aplicacion', 'application', 'applicazione', 'aplicativo', 'tablet', 'tableta', 'tablette',
  'ipad', 'android', 'shape', 'software', 'pantalla', 'screen', 'schermo', 'ecran', 'tela'];
const ENVIO = ['enviar', 'envio', 'reparar', 'reparacion', 'repair', 'ship', 'shipping', 'send it', 'send back',
  'return', 'devolver', 'riparare', 'riparazione', 'spedire', 'spedizione', 'reparation', 'envoyer',
  'renvoyer', 'expedier', 'reparo', 'consertar', 'devolucao', 'rma', 'tecnico', 'technical service'];
const GARANTIA = ['garantia', 'warranty', 'guarantee', 'garanzia', 'garantie', 'factura', 'invoice',
  'fattura', 'facture', 'fatura', 'compra', 'purchase', 'acquisto', 'achat'];
const COMERCIAL = ['comprar', 'precio', 'presupuesto', 'price', 'quote', 'quotation', 'buy', 'prezzo',
  'preventivo', 'acquistare', 'prix', 'devis', 'acheter', 'preco', 'orcamento', 'pedido', 'order',
  'ordine', 'commande', 'encomenda', 'comercial', 'sales', 'commerciale', 'vendite', 'traje nuevo',
  'new suit', 'electrodos', 'electrodes', 'elettrodi', 'conectores', 'connectors', 'connettori'];
const PAGO = ['pago', 'pagar', 'transferencia', 'iban', 'cuenta bancaria', 'payment', 'pay', 'bank',
  'transfer', 'pagamento', 'bonifico', 'paiement', 'virement', 'payer', 'pagar'];
const LAVADO = ['lavar', 'lavado', 'limpiar', 'wash', 'washing', 'clean', 'lavare', 'lavaggio', 'pulire',
  'laver', 'lavage', 'nettoyer', 'lavagem', 'limpar'];
const GRACIAS = ['gracias', 'thanks', 'thank you', 'grazie', 'merci', 'obrigado', 'obrigada'];
const DISCULPA = ['perdon', 'disculpa', 'sorry', 'scusa', 'scusate', 'desole', 'pardon', 'desculpa'];
const FUNCIONA = ['funciona', 'works', 'it works', 'funziona', 'fonctionne', 'marche', 'ok', 'perfecto',
  'perfect', 'perfetto', 'parfait', 'perfeito', 'listo', 'done', 'fatto', 'fait', 'feito'];
const REMOTO = ['anydesk', 'remoto', 'remote', 'remotely', 'distance', 'conectar', 'connect', 'connettere',
  'connecter', 'conectar', 'numero', 'number', 'codigo', 'code', 'codice'];

const RESPUESTAS = [
  // ---------- Saludo ----------
  { categoria: 'Saludo', texto: 'Hola, ¿en qué puedo ayudarte?', alias: ["how can i help you", "hello, how can i help you", "in cosa posso aiutarti", "in cosa posso aiutarla", "en quoi puis-je vous aider", "em que posso ajudar", "en que puedo ayudarte", "hola, en que puedo ayudarte"], claves: SALUDO },
  { categoria: 'Saludo', texto: 'Hola, buenos días. ¿En qué puedo ayudarte?', claves: SALUDO },
  { categoria: 'Saludo', texto: 'Hola, buenas tardes. ¿En qué puedo ayudarte?', claves: SALUDO },
  { categoria: 'Saludo', texto: 'Hola, mi nombre es Carlos, ¿en qué puedo ayudarte?', claves: ['nombre', 'name', 'nome', 'nom', 'quien', 'who'] },

  // ---------- Diagnóstico ----------
  { categoria: 'Diagnóstico', texto: '¿Qué mensaje te aparece en la pantalla?', alias: ["what message appears on your screen", "quel message s'affiche sur votre ecran", "que te aparece en la pantalla", "what appears on your screen", "que mensaje te aparece en la pantalla"], claves: [...NO_FUNCIONA, 'mensaje', 'message', 'messaggio', 'mensagem', 'aparece', 'appears', 'appare', "s'affiche"] },
  { categoria: 'Diagnóstico', texto: '¿Puedes enviarme un vídeo con el fallo?', alias: ["puedes enviarme un video", "can you send me a video", "puoi inviarmi un video", "pouvez-vous m'envoyer une video", "can you show me a video", "ciao, puoi inviarmi un video"], claves: NO_FUNCIONA },
  { categoria: 'Diagnóstico', texto: '¿Qué aplicación estás utilizando?', claves: APP },
  { categoria: 'Diagnóstico', texto: '¿Qué versión de software tienes instalada?', claves: ['version', 'versione', 'versao', 'actualizacion', 'actualizar', 'update', 'aggiornamento', 'mise a jour', 'atualizacao', 'software'] },
  { categoria: 'Diagnóstico', texto: '¿Qué modelo de tablet tienes?', alias: ["que modelo de tablet tienes"], claves: ['tablet', 'tableta', 'tablette', 'ipad', 'android', 'samsung', 'lenovo', 'huawei'] },
  { categoria: 'Diagnóstico', texto: '¿Tienes conexión a internet en la tablet?', alias: ["do you have an internet connection on the tablet", "as-tu une connexion internet sur la tablette"], claves: [...LICENCIA, 'internet', 'wifi', 'wi-fi', 'conexion', 'connection', 'connessione', 'connexion', 'conexao', 'offline'] },
  { categoria: 'Diagnóstico', texto: 'Dime tu número de licencia.', alias: ["tell me your license number", "dime el numero de tu licencia", "dime tu numero de licencia"], claves: LICENCIA },
  { categoria: 'Diagnóstico', texto: 'Dime el número de serie de tu MCI.', alias: ["tell me the serial number of your mci"], claves: [...MCI, 'serie', 'serial', 'seriale', 'numero de serie'] },
  { categoria: 'Diagnóstico', texto: '¿Están encendidas las MCI?', alias: ["estan encendidas las mci"], claves: MCI },
  { categoria: 'Diagnóstico', texto: '¿Parpadean en rojo?', claves: MCI },
  { categoria: 'Diagnóstico', texto: 'Enciende la MCI.', claves: MCI },

  // ---------- Soporte remoto (AnyDesk) ----------
  { categoria: 'Soporte remoto', texto: '¿Puedo conectarme en remoto a tu tablet?', alias: ["can i connect remotely", "can we connect remotely", "puedo conectarme en remoto", "dejame conectarme en remoto", "pouvons-nous nous connecter a distance"], claves: [...NO_FUNCIONA, ...LICENCIA] },
  { categoria: 'Soporte remoto', texto: 'Abre la app de AnyDesk y dime el número que aparece.', alias: ["open the anydesk application", "apri l'app di anydesk", "abre la app de anydesk", "abrela y dime el numero que aparece", "are you where the number appears"], claves: REMOTO },
  { categoria: 'Soporte remoto', texto: 'Tienes que aceptar mi conexión.', alias: ["deve accettare la mia connessione"], claves: REMOTO },
  { categoria: 'Soporte remoto', texto: 'Cambia el perfil de permiso a acceso total.', alias: ["change the permission profile to full access", "modifica il profilo di autorizzazione in accesso completo", "cambia el perfil de permiso", "tienes que cambiar el perfil de permiso", "primero cambia el perfil de permiso", "acceso total y pantalla completa"], claves: [...REMOTO, 'permiso', 'permission', 'permesso', 'autorisation', 'permissao', 'aceptar', 'accept', 'accettare', 'accepter', 'aceitar'] },
  { categoria: 'Soporte remoto', texto: 'Tienes que habilitar los permisos de la app.', video: 'permisos_de_aplicacion',claves: ['permiso', 'permisos', 'permission', 'permissions', 'permesso', 'permessi', 'autorisation', 'permissao'] },
  { categoria: 'Soporte remoto', texto: 'Ya tengo el control.', claves: [] },
  { categoria: 'Soporte remoto', texto: '¿Ves el puntero?', claves: [] },
  { categoria: 'Soporte remoto', texto: 'Vuelve a AnyDesk.', alias: ["vuelve a anydesk", "ok vuelve a anydesk", "return to anydesk", "go back to anydesk"], claves: [] },
  { categoria: 'Soporte remoto', texto: 'Vuelvo a reiniciar.', alias: ["i am going to restart", "vuelvo a reiniciar"], claves: [] },
  { categoria: 'Soporte remoto', texto: 'Baja un poco la pantalla.', claves: [] },
  { categoria: 'Soporte remoto', texto: 'Se ha perdido la conexión, vuelve a abrir AnyDesk y dime el número que aparece.', alias: ["se ha perdido la conexion", "j'ai perdu la connexion"], claves: ['desconect*', 'disconnect*', 'disconness*', 'deconnect*', 'desligou', 'perdido', 'lost', 'perso', 'perdu'] },
  { categoria: 'Soporte remoto', texto: 'Tenemos que instalar el plugin.', alias: ["we have to install the plugin"], claves: ['plugin', 'plug-in', 'complemento'] },
  { categoria: 'Soporte remoto', texto: 'Valida la licencia de nuevo.', alias: ["validate the license again"], claves: LICENCIA },

  // ---------- Batería y carga (informacion/02_baterias_carga) ----------
  {
    categoria: 'Batería y carga',
    titulo: 'Cómo se carga la MCI V4 (LEDs)',
    claves: ['carg*', 'charg*', 'caric*', 'recharg*', 'carreg*', 'bateria', 'battery', 'batteria', 'batterie', 'led', 'luz', 'light', 'luce', 'lumiere'],
    texto: `La MCI V4 se debe cargar siempre con su cargador oficial de 8,4 V.
Mientras está cargando, el LED del cargador cambia de verde a rojo, y cuando la batería está completamente cargada vuelve a verde.
Durante la carga la MCI no funciona; si se enciende, su LED será blanco.
Con la batería baja, la MCI muestra una luz verde intermitente.`,
  },
  {
    categoria: 'Batería y carga',
    texto: '¿De qué color se pone el LED del cargador cuando conectas la MCI?',
    claves: ['no carga', 'not charging', "doesn't charge", 'non carica', 'ne charge pas', 'nao carrega', 'carg*+no', 'charg*+not', 'bateria', 'battery', 'batteria', 'batterie'],
  },
  {
    categoria: 'Batería y carga',
    titulo: 'Fallo de batería (LED del cargador sigue verde)',
    video: 'cambio_de_bateria',
    claves: ['verde', 'green', 'vert', 'no carga', 'not charging', 'non carica', 'ne charge pas', 'nao carrega', 'se descarga', 'discharg*', 'scarica', 'decharge', 'descarrega'],
    texto: 'Si al conectar el cargador su luz sigue en verde y la MCI se enciende, indica un fallo de batería y hay que sustituirla.',
  },

  // ---------- Cinta de correr (Shape Space) ----------
  {
    categoria: 'Cinta de correr',
    titulo: 'Cinta lenta o se para: lubricar',
    video: 'lubricar_cinta_shape_space',
    claves: ['lubric*', 'lubrif*', 'cinta+lent*', 'cinta+para', 'cinta+frena', 'treadmill+slow', 'treadmill+stop*', 'tapis+lent', 'tapis+arret*', 'esteira+lenta'],
    texto: 'Cuando la cinta de correr va lenta o se para, hay que lubricarla.',
  },

  // ---------- Garantía ----------
  { categoria: 'Garantía', texto: '¿Puedes enviarme la factura de compra?', alias: ["can you send me the purchase invoice", "do you have the purchase invoice", "send me your purchase invoice", "puoi inviarmi la fattura d'acquisto", "tienes la factura de compra"], claves: GARANTIA },
  { categoria: 'Garantía', texto: 'Vamos a revisarlo.', alias: ["we are going to review it"], claves: [] },
  { categoria: 'Garantía', texto: 'Déjame consultar con el departamento de calidad.', claves: GARANTIA },

  // ---------- Envío / reparación ----------
  {
    categoria: 'Envío a reparación',
    titulo: 'Instrucciones de envío (Unión Europea)',
    claves: ENVIO,
    texto: `Hola {nombre},

Especificaciones de envío para países en la Unión Europea:

Tiene que enviarnos a nuestro centro en Madrid:

I-motion Group Global Ibérica S.L
Calle Labradores 13, 28660, Boadilla del Monte (Polígono industrial Prado del Espino) Madrid, España, donde revisaremos su producto para darle un diagnóstico. Los costes del envío corren por cuenta del cliente, por lo que en este caso usted gestionaría el envío.

Debes especificar el siguiente número de incidencia dentro de la caja: {ticket}

*Es importante que no utilice este teléfono* como contacto que entrega a la empresa de transporte al realizar su envío; en su lugar utilice el siguiente número de teléfono:

+34 680 32 61 64

De esta forma, ante cualquier contratiempo, la persona encargada de la logística podrá actuar con la mayor celeridad posible.

***Si va a realizar el envío desde otros países de fuera de la Unión Europea y territorios europeos (Canarias, Reunión, Azores, etc.), por favor consúltenos, ya que habría que tener en cuenta otros factores para las instrucciones de envío.***

Esperamos su confirmación de envío.`,
  },
  {
    categoria: 'Envío a reparación',
    titulo: 'Instrucciones de envío (fuera de la Unión Europea)',
    claves: [...ENVIO, 'aduana', 'customs', 'dogana', 'douane', 'alfandega', 'dhl', 'uk', 'reino unido', 'switzerland', 'suiza', 'usa', 'estados unidos'],
    texto: `Especificación de envío desde otros países de fuera de la Unión Europea.

Para evitar problemas con gestiones aduaneras, nosotros recomendamos hacer el envío a través de la empresa DHL, dado que es la empresa con la que trabajamos habitualmente para envíos internacionales; con cualquier otra empresa de envíos podríamos tener problemas imprevisibles que podrían dejar su equipo durante semanas retenido en aduanas.

Dirección de envío:
I-motion Group Global Ibérica S.L
Calle Labradores 13, 28660, Boadilla del Monte (Polígono industrial Prado del Espino) Madrid, España

Debe incluir el número de incidencia dentro de la caja: {ticket}

Contacto: Departamento de Servicio Técnico
*Es importante que no utilice este teléfono* como contacto que entrega a la empresa de transporte al realizar su envío; en su lugar utilice el siguiente número de teléfono:
+34 680 32 61 64
i-motion@i-motiongroup.com

De esta forma, ante cualquier contratiempo, la persona encargada de la logística podrá actuar con la mayor celeridad posible.

Debes saber que vas a asumir todos los gastos del envío. Para que el envío se haga sin problemas, debes incluir una factura que debes adjuntar con el envío, y esta factura debe ser de un valor bajo, 20-40 $ como máximo.

La factura tiene que ser de tu empresa y debe ir a nombre de I-motion Group Global Ibérica.

Debes indicar que es un módulo de comunicación inalámbrico que tiene batería interna que no se puede sacar y está dentro de la UN3481. Si vas a enviar un traje no sería necesario.

Se debe enviar con el Incoterms DDP, y tiene que ser pagada por tu empresa, en el que se especifica que el que envía el equipo debe pagar todos los costes de envío, incluidas aduanas.

En el caso de que den problemas con el tema de mercancía peligrosa, se debe dejar claro que las baterías están dentro del equipo y no se pueden sacar.

Nunca poner como descripción del material "Baterías", "Petaca" o algo similar. Se debe poner Módulo de Comunicación Inalámbrica (MCI).

***Si va a realizar el envío desde un país de la Unión Europea consúltenos, ya que las instrucciones de envío varían.***

Esperamos su confirmación de envío.`,
  },
  { categoria: 'Envío a reparación', texto: '¿Desde dónde me lo envías?', claves: ENVIO },
  { categoria: 'Envío a reparación', texto: '¿Me confirmas tu dirección de entrega?', alias: ["me confirmas tu direccion", "confirmame tu direccion de entrega"], claves: ['direccion', 'address', 'indirizzo', 'adresse', 'endereco', 'entrega', 'delivery', 'consegna', 'livraison', 'envio', 'shipping', 'spedizione'] },

  // ---------- Comercial / pagos ----------
  {
    categoria: 'Comercial',
    titulo: 'Contacto del departamento comercial',
    claves: COMERCIAL,
    texto: `Hola {nombre}, por favor ponte en contacto con nuestro departamento comercial.

Azucena: +34 630 74 03 72
Carlos: +34 649 43 95 14
Izhar: +34 690 16 07 07`,
  },
  {
    categoria: 'Comercial',
    titulo: 'Datos bancarios',
    claves: PAGO,
    texto: `Nº de cuenta:
BANK: BANCO SABADELL
ADDRESS BANK: C/ Castillo de Arévalo, s/n, 28230 Las Rozas de Madrid, Madrid
IBAN: ES35 0081 5229 7700 0118 7929
SWIFT/BIC: BSABESBBXXX`,
  },

  // ---------- Mantenimiento ----------
  {
    categoria: 'Mantenimiento',
    titulo: 'Instrucciones de lavado del traje',
    claves: LAVADO,
    texto: `LAVADO:

IMPORTANTE: Retire el MCI antes de comenzar a lavar el traje. Retire el cableado y los electrodos antes del lavado.

No es necesario lavarlo a diario; basta con quitarse el traje y colocarlo en un lugar bien ventilado.
No lavar en seco.
No lavar a máquina ni utilizar secadora.
No sumergir en agua caliente.
Lavar siempre a mano con agua fría y detergente neutro o jabón suave.
El tiempo de lavado no debe ser excesivo; se recomienda un máximo de 20 minutos.
No utilizar detergentes ni productos agresivos. Evitar la lejía, los blanqueadores o los agentes abrillantadores.
Colgar en una percha y situar en una zona ventilada tras el lavado (evitar la luz solar directa).
Una vez seco el traje, vuelva a montar el cableado y colóquelo en un lugar bien ventilado.`,
  },

  // ---------- Cortesía ----------
  { categoria: 'Cortesía', texto: 'Dame un momento.', claves: [] },
  { categoria: 'Cortesía', texto: 'Disculpa la espera.', alias: ["desole pour l'attente", "disculpa la espera"], claves: ['esperando', 'waiting', 'still waiting', 'aspetto', 'attendo', "j'attends", 'aguardo', 'estou esperando'] },
  { categoria: 'Cortesía', texto: 'Disculpa las molestias.', claves: NO_FUNCIONA },
  { categoria: 'Cortesía', texto: 'No te preocupes.', claves: DISCULPA },
  { categoria: 'Cortesía', texto: 'Gracias a ti.', alias: ["gracias a usted", "thank you very much"], claves: GRACIAS },
  { categoria: 'Cortesía', texto: 'Te voy indicando.', claves: [] },
  { categoria: 'Cortesía', texto: 'Prueba y me dices.', alias: ["prova e fammi sapere", "test it and let me know"], claves: [] },
  { categoria: 'Cortesía', texto: '¿Ya te funciona?', alias: ["ya te funciona", "does it work"], claves: [] },
  { categoria: 'Cortesía', texto: 'Ya está funcionando.', claves: FUNCIONA },
  { categoria: 'Cortesía', texto: 'Sí, por supuesto.', claves: [] },
  { categoria: 'Cortesía', texto: 'Estoy hasta las 18:30 h.', claves: ['horario', 'hours', 'orario', 'horaire', 'mañana', 'tomorrow', 'domani', 'demain', 'amanha'] },
  { categoria: 'Cortesía', texto: 'Me desconecto.', claves: FUNCIONA },
];
