// Equivalencias para buscar en los manuales (en castellano) a partir de mensajes
// en otros idiomas o con otras palabras. Clave: palabra sin tildes en minúscula;
// valor: palabras en castellano que se buscan en su lugar.
// Para añadir una: 'palabra': 'equivalente en castellano'.

const SINONIMOS = {
  // Licencia / acceso
  license: 'licencia', licence: 'licencia', licenza: 'licencia', licenca: 'licencia',
  activate: 'activar licencia', attivare: 'activar licencia', activer: 'activar licencia', ativar: 'activar licencia',
  validate: 'validar licencia', validare: 'validar licencia', valider: 'validar licencia',
  password: 'contrasena', contrasena: 'contrasena', passwort: 'contrasena', 'mot': 'contrasena', senha: 'contrasena',
  login: 'login acceso', user: 'usuario', utente: 'usuario', utilisateur: 'usuario', usuario: 'usuario',
  // Copia de seguridad / datos
  backup: 'copia seguridad', sauvegarde: 'copia seguridad', salvataggio: 'copia seguridad', 'copia': 'copia seguridad',
  restore: 'recuperar copia', ripristinare: 'recuperar copia', restaurer: 'recuperar copia', restaurar: 'recuperar copia',
  client: 'cliente', clients: 'clientes', customer: 'cliente', customers: 'clientes', cliente: 'cliente', clienti: 'clientes',
  // Programas / sesiones
  program: 'programa', programs: 'programas', programme: 'programa', programma: 'programa', programmi: 'programas',
  session: 'sesion', sessione: 'sesion', seance: 'sesion', sessao: 'sesion', training: 'entrenamiento',
  workout: 'entrenamiento', allenamento: 'entrenamiento', entrainement: 'entrenamiento', treino: 'entrenamiento',
  intensity: 'intensidad', intensita: 'intensidad', intensite: 'intensidad', intensidade: 'intensidad',
  group: 'grupo', groups: 'grupos', gruppo: 'grupo', groupe: 'grupo', grupo: 'grupo',
  voucher: 'bono', vouchers: 'bonos', abbonamento: 'bono', abonnement: 'bono', bonus: 'bono',
  language: 'idioma', lingua: 'idioma', langue: 'idioma', idioma: 'idioma',
  // Equipo
  suit: 'traje bio-jacket', jacket: 'bio-jacket', tuta: 'traje', combinaison: 'traje', gilet: 'chaleco',
  vest: 'chaleco', pants: 'pantalon', trousers: 'pantalon', pantaloni: 'pantalon', pantalon: 'pantalon', calca: 'pantalon',
  electrode: 'electrodo', electrodes: 'electrodos', elettrodo: 'electrodo', elettrodi: 'electrodos', eletrodo: 'electrodo',
  module: 'mci modulo', modulo: 'mci modulo', magnet: 'magnetico', magnetic: 'magnetico', magnetique: 'magnetico', magnetico: 'magnetico',
  battery: 'bateria', batteria: 'bateria', batterie: 'bateria', bateria: 'bateria',
  charge: 'carga', charging: 'carga', charger: 'cargador', caricare: 'carga', carica: 'carga', caricatore: 'cargador',
  recharger: 'carga', chargeur: 'cargador', carregar: 'carga', carregador: 'cargador',
  light: 'luz led color', luce: 'luz led color', lumiere: 'luz led color', luz: 'luz led color', led: 'led color',
  red: 'rojo', rosso: 'rojo', rouge: 'rojo', vermelho: 'rojo', green: 'verde', vert: 'verde', blue: 'azul', blu: 'azul', bleu: 'azul',
  orange: 'naranja', arancione: 'naranja', yellow: 'amarillo', giallo: 'amarillo', jaune: 'amarillo', grey: 'gris', gray: 'gris', grigio: 'gris',
  blink: 'parpadeo', blinking: 'parpadeo', lampeggia: 'parpadeo', clignote: 'parpadeo', pisca: 'parpadeo',
  connect: 'conectar conexion', connection: 'conexion', connessione: 'conexion', connexion: 'conexion', conexao: 'conexion',
  bluetooth: 'bluetooth conexion', pair: 'vincular conectar', pairing: 'vincular conectar',
  tablet: 'tablet', tablette: 'tablet', ipad: 'tablet',
  screen: 'pantalla', schermo: 'pantalla', ecran: 'pantalla', tela: 'pantalla',
  // Bioimpedancia / pulsómetro
  bioimpedance: 'bioimpedancia', bodypro: 'bioimpedancia bodypro', ibodypro: 'bioimpedancia bodypro',
  scale: 'bioimpedancia', bilancia: 'bioimpedancia', balance: 'bioimpedancia',
  heart: 'pulsometro', 'heartrate': 'pulsometro', cardio: 'pulsometro', pulsometro: 'pulsometro', cardiofrequenzimetro: 'pulsometro',
  // Shape Space / Bike
  treadmill: 'cinta', tapis: 'cinta', esteira: 'cinta', belt: 'cinta', nastro: 'cinta',
  lubricate: 'lubricacion', lubrificare: 'lubricacion', lubrifier: 'lubricacion', lubrificar: 'lubricacion', lubricar: 'lubricacion',
  align: 'alineacion', alignment: 'alineacion', allineamento: 'alineacion', alignement: 'alineacion',
  vacuum: 'vacio vacuum', vacum: 'vacio vacuum', vuoto: 'vacio', vide: 'vacio', vacuo: 'vacio',
  pump: 'bomba', pompa: 'bomba', pompe: 'bomba', bomba: 'bomba',
  bike: 'bike', bicycle: 'bike', bici: 'bike', velo: 'bike',
  // Mantenimiento / garantía
  wash: 'lavado', washing: 'lavado', lavare: 'lavado', laver: 'lavado', lavar: 'lavado',
  clean: 'limpieza', cleaning: 'limpieza', pulire: 'limpieza', nettoyer: 'limpieza', limpar: 'limpieza',
  disinfect: 'desinfeccion', disinfettare: 'desinfeccion', desinfecter: 'desinfeccion',
  warranty: 'garantia', guarantee: 'garantia', garanzia: 'garantia', garantie: 'garantia', garantia: 'garantia',
  contraindication: 'contraindicaciones', contraindications: 'contraindicaciones', pregnant: 'contraindicaciones embarazo',
  pacemaker: 'contraindicaciones marcapasos',
  // Ajustes
  settings: 'ajustes', impostazioni: 'ajustes', parametres: 'ajustes', configuracoes: 'ajustes',
  trainer: 'entrenador', trainers: 'entrenadores', coach: 'entrenador', istruttore: 'entrenador', entraineur: 'entrenador',
  admin: 'administrador', administrator: 'administrador', amministratore: 'administrador',
  center: 'centro', centre: 'centro', centro: 'centro', studio: 'centro',
  calibration: 'calibracion', calibrazione: 'calibracion', etalonnage: 'calibracion',
};

// Palabras que indican de qué producto se habla (para dar prioridad a su manual).
const PRODUCTOS_MANUAL = {
  'i-motion V25': ['v25', 'bio-jacket', 'biojacket', 'jacket'],
  iShape: ['ishape', 'i-shape', 'beauty box', 'esthetic'],
  'Shape Bike': ['shape bike', 'bike', 'bici', 'bicicleta'],
  'Shape Space': ['shape space', 'space', 'cinta', 'treadmill', 'tapis'],
  Electropilates: ['pilates', 'electropilates', 'reformer'],
  iFace: ['iface', 'i-face', 'parches', 'patches'],
  iPhysio: ['iphysio', 'i-physio', 'physio', 'fisio'],
};
