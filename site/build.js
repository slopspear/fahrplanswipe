// schedule.json des CCC -> Vortragsliste mit Themen und Schlagwörtern.
// Im Browser: await buildTalks(json). Auf der Konsole: node build.js schedule.json talks.json
// Muss als einzelne Datei lauffähig bleiben, damit sich talks.json auch ohne den Rest der App erzeugen lässt.

// Themen: Name = Suchmuster. Die Namen sind zugleich die Schlüssel gespeicherter Schalter, nicht umbenennen
const TOPICS = {
  'IT-Sicherheit': String.raw`securit|sicherheitslück|exploit|vulnerab|schwachstell|hack(?:ing|ed)|pentest|malware|ransomware|fuzz|\bcve\b|0-?day|jailbreak`,
  'Reverse Engineering': String.raw`reverse.?engineer|firmware|decompil|ghidra|glitching|disassembl`,
  'Hardware & Elektronik': String.raw`hardware|elektronik|electronics|löt|solder|\bpcb|platine|fpga|microcontroller|mikrocontroller|esp32|arduino|\bchips?\b|risc-?v`,
  Kryptographie: String.raw`krypto|crypto(?!curr)|verschlüssel|encrypt|post-?quant|\btls\b|signal.protocol|zero.knowledge`,
  'KI & Machine Learning': String.raw`\b(?:ki|ai|llms?|gpt)\b|künstliche.intelligenz|artificial.intelligence|machine.learning|neural|sprachmodell|language.model|deepfake`,
  'Datenschutz & Überwachung': String.raw`datenschutz|privacy|überwach|surveill|tracking|chatkontrolle|chat.control|vorratsdaten|palantir|gesichtserkenn|facial.recog|biometr|\bdsgvo|gdpr|spyware|staatstrojan`,
  'Netzpolitik & Recht': String.raw`netzpolitik|gesetz|\blaw\b|legal|regulier|regulat|policy|informationsfreiheit|klage|urteil|gericht|digital.rights|grundrecht`,
  'Gesellschaft & Politik': String.raw`gesellschaft|societ|politik|politic|demokrat|democra|faschis|fascis|rechtsextrem|kapitalis|capitalis|\bafd\b|migrant|migrationsp|abschieb|deportation|protest|aktivis|activis`,
  'Queer & Feminismus': String.raw`queer|feminis|gender|\btrans\b|lgbt|\bflinta|patriarch`,
  'Klima & Energie': String.raw`klima|climate|energie|energy|solar|photovolta|stromnetz|power.grid|batter|nachhaltig|sustainab|co2`,
  Naturwissenschaft: String.raw`physik|physic|biolog|chemi[es]|astronom|quant(?:um|en)|teleskop|telescope|genom|\bdna\b|forschung|mathemat`,
  Raumfahrt: String.raw`raumfahrt|satellit|\bspace(?:craft|flight)|rakete|rocket|\borbit|\besa\b|\bnasa\b|\bmars\b`,
  'Netzwerke & Infrastruktur': String.raw`netzwerk|networking|\bbgp\b|\bdns\b|ipv6|router|rechenzentr|data.?cent|kubernetes|sysadmin|\bcloud\b|self-?host|freifunk|glasfaser`,
  'Open Source & Software': String.raw`open.?source|freie.software|free.software|\blinux\b|\brust\b|python|\bnix(?:os)?\b|programmier|programming|compiler|\bgit\b|\bkernel\b|javascript`,
  'Funk & Mobilfunk': String.raw`funk(?!tion)|\bradio|\bsdr\b|\bham\b|antenn|bluetooth|lora(?:wan)?\b|meshtastic|meshcore|mobilfunk|\b[45]g\b|\blte\b|\brfid|\bnfc\b`,
  'Kunst & Kultur': String.raw`kunst(?!stoff)|\barts\b|\bartis|\bart.(?:and|project|install)|kultur|culture|theater|\bfilm|literatur|lesung|poetry|ausstellung|design`,
  'Musik & Performance': String.raw`musik|music|konzert|concert|\bdj\b|synth|live.?set|\bsound|karaoke|\bchor\b|singen|\btanz|\bdance`,
  'Spiele & Retro': String.raw`\bspiel|\bgam(?:e|es|ing)\b|\bretro(?!sp)|\bc64\b|amiga|demoscene|demoszene|konsole|nintendo|tabletop|\bpen.?(?:&|and).?paper|puzzle`,
  'Bildung & Jugend': String.raw`bildung|education|schule|school|lehr(?:er|kr)|teach|jugend|\bkids|kinder|children|einsteiger|beginner|anfänger`,
  'Making & Handwerk': String.raw`3d-?dru|3d-?print|\bmaker|makerspace|hackerspace|hackspace|stricken|knit|häkel|crochet|nähen|sewing|lockpick|basteln|laser|sticke`,
  'Medien & Journalismus': String.raw`journalis|medien|\bmedia\b|desinformation|disinformation|podcast|fediverse|mastodon|social.media|recherche|wikipedia`,
  'Gesundheit & Körper': String.raw`gesundheit|health|medizin|medic(?:al|ine)|patient|psych|yoga|autis|adhs|adhd|neurodiver|mental|inklusion|barrierefrei|accessib`,
  'Mobilität & Verkehr': String.raw`mobilität|mobility|\bbahn|verkehr|\btrain|railway|\bauto(?:s)?\b|\bcars?\b|fahrrad|bicycle|\böpnv|e-?scooter`,
  'Community & Treffen': String.raw`\bmeet-?up|treffen|vernetz|get.together|austausch|stammtisch|community`,
  'Essen & Trinken': String.raw`\bessen\b|\bfood|kochen|cooking|kaffee|coffee|\bmate\b|\btee\b|\btea\b|\bbier|\bbeer|cocktail|ferment`,
};

// Schlagwörter: gepflegter Katalog, Deutsch und Englisch zusammengefasst. Eine Zeile je Begriff: Name = Suchmuster
const KEYWORD_LIST = String.raw`
Schadsoftware = malware|ransomware|trojaner|botnet|infostealer|spyware
Sicherheitslücken = vulnerabilit|schwachstelle|sicherheitslücke|\bcve\b|zero-?day|0-?day|exploit(?:s|ing|able|ation)?\b
Fuzzing = fuzz(?:ing|er)
Reverse Engineering = reverse.?engineer|ghidra|decompil|disassembl
Firmware & Bootloader = firmware|bootloader|secure.?boot|\buefi\b|\bbios\b|coreboot
Glitching & Seitenkanäle = glitch(?:ing)?.?(?:attack|angriff)?\b(?!.?art)|side.?channel|seitenkan|fault.injection
Betriebssystem-Kernel = \bkernel
Browser = \bbrowser|firefox|chromium|webassembly
Android = \bandroid|grapheneos|lineageos
Apple & iOS = \bapple\b|\bios\b|iphone|macos
Windows & Microsoft = \bwindows\b(?!.of)|microsoft|active.directory
Passwörter & Passkeys = passwort|password|passkey|yubikey|fido2?\b|credential
Digitale Identität = \beid\b|\beudi|digital(?:e|er|en)?.(?:id|ident)|ausweis|identity.wallet
Phishing & Betrug = phishing|\bscam|betrug|\bfraud
IT-Notfälle & Disclosure = incident.response|disclosure|bug.?bount|\bcert\b|triage
Hacktivismus = hacktivis|\bleaks?\b|leaked|ddosecrets|whistleblow
Mikrocontroller = mi[kc]ro.?[kc]ontroller|esp32|esp8266|arduino|\bstm32|\brp2040|raspberry.pi.pico
Raspberry Pi = raspberry
Löten = \blöt|solder|\bsmd\b|reflow
Platinen & KiCad = \bpcbs?\b|platine|\bkicad
Chipdesign & FPGA = \bfpga|\basic\b|silicon|chip.?design|risc-?v|tape-?out|halbleiter|semiconductor
Badges & Blinkies = \bbadge|blink(?:y|ies|end)
LEDs & Licht = \bleds?\b(?=[^.]{0,40}(?:strip|matrix|light|panel|badge|wand|cube|lamp|blink))|ws2812|lichtkunst|lichtinstallation|light.art
3D-Druck = 3d.?(?:dru|print)|additive.manufact
Roboter & Drohnen = \brobot|\bdrohne|\bdrones?\b
Smart Home & IoT = smart.?home|\biot\b|home.?assistant|zigbee|\bmatter.(?:proto|devi)|tasmota
Reparatur = reparier|repair|recht.auf.repar
Messtechnik & Sensoren = sensor|oszilloskop|oscilloscope|messger|spectrometer
Verschlüsselung = verschlüssel|encrypt|kryptogra|cryptogra|\btls\b
Post-Quanten-Kryptographie = post.?quant|quantum.safe|quantensicher
Quantencomputer = quantum.comput|quantencomput|\bqubit
Kryptowährungen = bitcoin|blockchain|ethereum|cryptocurr|kryptowähr|\becash|namecoin|monero
Messenger = messenger|\bsignal.(?:app|messenger|protocol)|whatsapp|telegram|matrix.(?:protocol|chat|server|element)|\bxmpp|\bmls\b
Anonymität & Tor = \btor\b(?!.zu)|anonymity|anonymität|onion.(?:service|rout)|relay.operator
VPN = \bvpn|wireguard
Sprachmodelle = \bllms?\b|sprachmodell|language.model|chatgpt|\bgpt|\bclaude\b
KI-Agenten & Coding = agentic|ai.agent|ki-agent|coding.agent|vibe.?cod|\bprompt
KI-Kritik = ai.slop|\bslop\b|ai.bubble|ki-blase|ai.hype|ki-hype|ki-kritik|against.ai
Bildgenerierung & Deepfakes = deepfake|image.(?:model|generat)|generative.ai|generative.ki
Lokale KI = local.(?:llm|ai|model)|lokale.(?:ki|llm)|self-?hosted.(?:ai|llm)|ollama|llama\.cpp
Staatliche Überwachung = staatstrojaner|chatkontrolle|chat.control|vorratsdaten|geheimdienst|intelligence.(?:agenc|service)|\bnsa\b|\bbnd\b|surveillance|überwachung
Biometrie & Gesichtserkennung = biometri|gesichtserkenn|facial.recog|face.recog
Polizei = polizei|police|palantir|predictive.polic
Tracking & Werbung = \btracking|\btracker|data.broker|datenhändler|advertis|werbeindustr|\badtech
Datenschutzrecht = \bdsgvo|\bgdpr|datenschutz(?:recht|behörd|grundverord|beauftr)
Zensur = zensur|censor|internet.shutdown|netzsperre
Informationsfreiheit = informationsfreiheit|freedom.of.information|\bfoia|\bifg\b|fragdenstaat|transparenzgesetz
Urheberrecht = urheberrecht|copyright|creative.commons|public.domain
EU-Regulierung = cyber.resilience|\bcra\b|\bdma\b|\bdsa\b|ai.act|\beu.(?:commission|kommission|law|regul)|digital.(?:markets|services).act
Digitale Verwaltung = verwaltung|e-?government|onlinezugang|\bbehörde|public.administration|registermodern
Digitale Souveränität = souverän|sovereign
Plattformen & Big Tech = big.?tech|instagram|facebook|\bmeta\b.(?:platform|ads)|tiktok|enshittif|plattform(?:regul|ökon|kapital)
Fediverse = fediverse|mastodon|activitypub|pixelfed|peertube|federated
Desinformation = desinform|disinform|misinform|fake.?news|propaganda
Journalismus & Recherche = journalis|investigativ|\bosint|recherch
Podcasts & Radio = podcast|hörspiel|radio.?(?:show|sendung|play)|\baudio.?play|live-?radio
Wikipedia & Wikidata = wikipedia|wikidata|wikimedia
Offene Daten = open.?data|offene.daten|openstreetmap|\bosm\b
Karten & Geodaten = openstreetmap|\bgeo(?:data|daten|inform)|kartogra|cartogra|\bgps\b|\bgnss|custom.maps
Rechtsextremismus = rechtsextrem|neonazi|\bnazis?\b|\bafd\b|far.?right|faschis|fascis
Antifaschismus & Protest = antifa|\bprotest|widerstand|resistance|civil.disobed|ziviler.ungehors
Arbeit & Gewerkschaft = gewerkschaft|\bunions?\b|\bstreik|arbeitskampf|labou?r.(?:rights|movement|union)|workers
Flucht & Migration = migrant|migrationsp|abschieb|deportation|geflüchtet|refugee|asyl|frontex|seenotrettung|\bborders?\b.(?:regime|control|surveil)
Krieg & Militär = \bkrieg|warfare|militär|military|ukraine|\bgaza|weapon|waffen
Humanitäre Hilfe = humanit(?:är|arian)|\bcadus|katastrophen(?:hilf|schutz)|disaster.(?:relief|respon)|rescue
Anarchismus & Selbstorganisation = anarch|mutual.aid|hausprojekt|do-?ocracy|syndikat
Kapitalismuskritik = kapitalis|capitalis|sozialis|socialis|marx|degrowth
Kolonialismus & Globaler Süden = kolonial|colonial|global.south|globale[rn]?.süden
Feminismus = feminis|\bflinta|haecksen|patriarch
Queer & Trans = \bqueer|\btrans\b|transgender|lgbt|non-?binary|nicht-?binär
Beziehungen & Dating = polyam|monogam|\bdating|beziehungs(?:form|norm)|relationship.(?:anarch|style)
Wohnen & Stadt = \bmieten?\b|wohnung|\bwohnen|\bhousing|stadtentwickl
Sexualität & Kink = \bkink|\bsex(?:uality|ualität|work|arbeit)?\b|\bbdsm|shibari|\brope\b
Awareness & Gewaltschutz = awareness|gewaltschutz|sexual.violence|sexualisierte|stalking|domestic.viol|häusliche.gewalt
Klimakrise = klima(?:krise|wandel|schutz|gerecht|bewegung)|climate|fossil
Energie & Stromnetz = stromnetz|power.?grid|energiewende|solar|photovolta|balkonkraft|wärmepumpe|\bbatter(?:y|ies|ie)
Nachhaltige IT = nachhaltig|sustainab|green.it|e-?waste|elektroschrott|permacomput
Rechenzentren = rechenzentr|data.?cent
Astronomie = astronom|teleskop|telescope|planetarium|sonnenfinsternis|galaxies|galaxien|black.hole|sternwarte|exoplanet
Raumfahrt & Satelliten = raumfahrt|satellit|spacecraft|spaceflight|\brocket|rakete|cubesat|starlink|\bisru\b
Physik = \bphysi[ck]s?\b|particle|teilchen|\bcern\b|\bfusion(?:s|.react|.energ)|nuclear
Biologie & Biohacking = biolog|biohack|\bdna\b|genom|\bcrispr|bioprint|synthetic.bio|mikrobio
Mathematik = mathemat|\bmath\b|theorem|geometr
Wissenschaft & Forschung = open.science|wissenschaftskomm|academi[ac]|citizen.scien|peer.review|\bphd\b
Heimnetz & Selbsthosting = self-?host|home.?lab|homeserver|nextcloud|selfhost
Server & Container = kubernetes|docker|container|\bsysadmin|devops|\bproxmox|\bansible|virtuali[sz]
Internet-Infrastruktur = \bbgp\b|\bdns\b|ipv6|\bisps?\b|glasfaser|fib(?:er|re).optic|internet.exchange|routing|subsea|netzneutral|net.neutral
Freifunk & Mesh = freifunk|\bmesh|reticulum
LoRa & Meshtastic = \blora(?:wan)?\b|meshtastic|meshcore|reticulum
WLAN = \bwlan|\bwi-?fi
Bluetooth = bluetooth|\bble\b
NFC & RFID = \bnfc|\brfid|proxmark|flipper.zero|mifare
Mobilfunk = mobilfunk|\b[45]g\b|\blte\b|\bsim-?(?:card|karte)|\besim|baseband|cellular.net|\bims[i-]
Telefonie & DECT = \bdect|\bvoip|telefonnetz|telephon|\beventphone|\bpoc\b|asterisk
Amateurfunk & SDR = amateurfunk|ham.radio|\bsdr\b|software.defined.radio|funkamateur|gnu.?radio|antenn
Linux = \blinux|\bdebian|systemd|\bubuntu
Nix = \bnixos|nixpkgs|\bnix.(?:flake|shell|store|package)
Rust = \brust\b
Python = \bpython|micropython
Programmiersprachen & Compiler = compiler|programmiersprache|programming.language|\bllvm|haskell|\blisp|assembl(?:y.lang|er\b)
Git & Entwicklung = \bgit\b|github|gitlab|forgejo|codeberg|ci/cd|code.review
Datenbanken = datenbank|database|\bsql\b|postgres
Freie Software = freie.software|free.software|\bfsfe|\bfoss|\bfloss\b|libre.software|\bgnu\b
Supply Chain & Pakete = supply.chain|lieferkette|\bnpm\b|package.manag|reproducible.build|\bsbom
Memory Safety = memory.(?:safe|corrupt)|buffer.overflow|use-after-free|\bcheri\b
Editoren & Terminal = \bemacs|\bvim\b|neovim|\btmux|command.line|kommandozeile|terminal.(?:emul|user|app)
CTF & Rätsel = \bctf\b|capture.the.flag|\bpuzzle|\brätsel|escape.?room
Retro-Computer = \bretro(?!sp)|\bc64\b|commodore|\bamiga|vintage.comput|atari|mainframe
Konsolen & Emulation = nintendo|playstation|\bxbox|gameboy|game.boy|\bemulat(?:or|ion)
Spieleentwicklung = game.?(?:dev|jam|engine|design)|spieleentwick|\bgodot|\bunity\b
Brett- & Rollenspiele = brettspiel|board.?game|tabletop|pen.?(?:&|and|n).?paper|rollenspiel|role.?play|werwolf|kartenspiel|card.game
Demoszene = demo.?sc?zene|demo.?scene|\bshader|demoparty
Techno & Elektro = \btechno\b|electro\b|\bhouse\b.(?:music|set)|\bacid\b|\btrance|minimal.techno|\brave
Drum & Bass, Breaks = drum.{0,5}bass|\bdnb\b|breakbeat|jungle|\bbreaks\b|dubstep
Ambient & Experimentelles = \bambient|\bdrone.(?:music|sound)|experimental.(?:music|sound|elec)|\bnoise\b.(?:music|set|art)|soundscape|field.record
Punk, Metal & Konzerte = \bpunk|\bmetal\b.(?:band|music)|\bconcert|konzert|\bband\b
Synthesizer = synth(?:s|esi[sz]er)?\b|modular|eurorack
Livecoding = live.?cod|\bstrudel\b|algorave|tidal.?cycles|sonic.pi
Musikproduktion & DJing = \bableton|music.prod|musikprod|\bdj.(?:workshop|work|ing)|sound.design|\bmixer|audio.engineer
Singen & Jam = \bchor\b|\bchoir|singen|karaoke|\bjam\b|sing-?along
Tanz & Bewegung = \btanz(?:en|kurs|work)|\bdanc(?:e|ing).(?:class|work|less)|akrobat|acrobat|\byoga|jongl|juggl|contact.improv
Medienkunst & Installation = medienkunst|media.art|installation.(?:art|by)|kunstinstall|interactive.(?:install|exhib)|ausstellung|exhibition|digital.art
Zeichnen & Gestaltung = zeichn|\bdrawing|illustrat|calligra|kalligra|typogra|lettering|\bplotter|\bzines?\b
Film & Video = \bfilm|\bcinema|\bkino\b|dokumentar|documentary|video.?(?:prod|edit|schnitt)|broadcast
Fotografie = fotogra|photogra|\bcamera|\bkamera
Theater & Lesungen = theater|theatre|\blesung|\bpoetry|kabarett|stand-?up|\bimpro(?:v|theater)
Literatur & Science-Fiction = science.?fiction|sci-?fi|solarpunk|cyberpunk|\broman\b|\bnovels?\b|literatur
Geschichte & Hackerkultur = hacker(?:kultur|.culture|.ethic|ethik|.histor)|computergeschichte|computer.histor|history.of|geschichte.de[rs]
Textil & Stricken = strick(?:en|masch)|knit|häkel|crochet|\bnähen|sewing|sticken|embroider|weaving|weben|textil|cross.?stitch
Lockpicking = lockpick|lock.?sport|schlösser.(?:öffn|knack)|schließ(?:anlage|system)
Holz, Metall & Laser = laser.?cut|holz(?:werk|bearb)|wood.?work|\bcnc\b|schweißen|welding|\bschmied
Hackspaces = hackspace|hackerspace|makerspace|fablab|\bchaostreff|erfa-?kreis
Eventinfrastruktur = \bc3noc|\bc3voc|c3nav|\bengelsystem|\bcongress.(?:infra|network|build)|infrastructure.review|event.infra
Schule & Lehre = \bschul|\bschool|unterricht|teacher|lehrkr|lehrer|\bteaching|curricul
Kinder & Jugend = \bkinder|\bkids|\bchildren|jugend|junghacker|eltern|\bparents
Einsteigerfreundlich = beginner|einsteiger|anfänger|no.prior.knowledge|keine.vorkenntnisse|\bintroduct(?:ion|ory).to|einführung.in
Neurodiversität = neurodiv|autis(?:m|t(?!ici))|\badhs|\badhd
Psyche & Selbstfürsorge = mental.health|psychisch|burn-?out|\btherap|selbstfürsorge|self-?care|meditat|depress
Barrierefreiheit = barrierefrei|accessibility|\bblind(?:e|en|er|ness)?\b|screenreader|gebärden|sign.language|\bdeaf|behinder|disabilit
Medizin & Medizintechnik = medizin|medical|medicine|\bhospital|krankenhaus|insulin|implant|patient
E-Health & Patientenakte = patientenakte|\bepa\b|gematik|e-?health|gesundheitsdaten|health.data|telematik
Drogen & Substanzen = cannabis|\bdrogen|\bdrugs?\b|psychedel|substanz(?:en|konsum)
Bahn & ÖPNV = \bbahn|\brail|\btrains?\b|\böpnv|public.transport|nahverkehr|eurobalise|deutschlandticket|interrail
Autos & Fahrzeuge = \bcan-?bus|\bvehicle|fahrzeug|\bautos?\b|electric.car|elektroauto|\btesla\b|charging.station|ladesäule
Fahrrad = fahrrad|\bbicycl|\bbikes?\b|e-?bike
Kochen & Backen = \bkochen|cooking|\bbacken|\bbaking|\brezept|\brecipe|fingerfood|brunch|nudel
Tee, Kaffee & Mate = \btee\b|\btea\b|\bkaffee|\bcoffee|\bmate\b|espresso
Bier, Cocktails & Fermentation = \bbier|\bbeer|cocktail|\bwhisky|ferment|\bwein\b|\bwine\b
Vegan = \bvegan
Stadtführungen = hackertour|stadtführung|city.tour|guided.tour|rundgang|miniatur.wunderland
Quiz & Shows = \bquiz|game.?show|\bjeopardy|lightning.talk|powerpoint.karaoke|hacker.jeopardy
Bezahlen & Finanzen = \bpayment|bezahl|\bbank(?:en|ing|s)?\b|digital.euro|\bgeldauto|\batms?\b|\btaler\b
Wahlen & Beteiligung = \bwahl(?:en|comput|recht|softw)|\belection|\bvoting|bürgerbeteil|bürgerrat|citizen.assembl
Vereine & Ehrenamt = ehrenamt|\bverein(?:e|s|sarbeit)?\b|volunteer|\bngos?\b|non-?profit
`;
const KEYWORDS = Object.fromEntries(
  KEYWORD_LIST.trim()
    .split('\n')
    .map(line => line.split(' = ')),
);

// Umlaute als Buchstabe + '_' schreiben: so gilt das eingebaute \b auch für sie, und die Suche bleibt schnell
const UMLAUTS = {ä: 'a_', ö: 'o_', ü: 'u_', ß: 's_'};
const fold = text =>
  text.toLowerCase().replace(/[^\x00-\x7f]/g, char => (/\p{L}/u.test(char) ? (UMLAUTS[char] ?? '__') : ' '));
const compilePatterns = catalog =>
  Object.entries(catalog).map(([name, pattern]) => [name, new RegExp(fold(pattern), 'g')]);
const TOPIC_PATTERNS = compilePatterns(TOPICS);
const KEYWORD_PATTERNS = compilePatterns(KEYWORDS);

// Die häufigsten Treffer, Titel zählt dreifach. In kurzen Beschreibungen genügt immer eine Erwähnung
function findTags(patterns, head, body, max, minHits) {
  const count = (text, pattern) => text.match(pattern)?.length || 0;
  return patterns
    .map(([name, pattern]) => [name, 3 * count(head, pattern) + count(body, pattern)])
    .filter(([, hits]) => hits >= minHits || (hits && body.length < 500))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([name]) => name);
}

const ENTITIES = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};
function decodeEntity(entity, code, name) {
  if (name) return ENTITIES[name] ?? entity;
  return +code <= 0x10ffff ? String.fromCodePoint(+code) : entity;
}
const stripHtml = text =>
  (text || '')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:#(\d+)|(\w+));/g, decodeEntity)
    .replace(/[ \t]+/g, ' ')
    .trim();

// Markdown als reiner Text. Code bleibt wörtlich, ~~Durchgestrichenes~~ auch, sonst kehrt sich der Sinn um.
// Genderstern und Namen_mit_Strich sind keine Auszeichnung
function stripMarkdown(text) {
  const code = /(```[^]*?```|`[^`\n]+`)/;
  return (text || '')
    .replace(/\r\n?/g, '\n')
    .split(code)
    .map((part, i) => (i % 2 ? part.replace(/^```\w*\n?|```$|^`|`$/g, '') : stripProse(part)))
    .join('')
    .replace(/\n{3,}/g, '\n\n');
}
function stripProse(text) {
  return (
    text
      // Maskierte Zeichen (\*) solange in einen privaten Unicode-Bereich verschieben
      .replace(/\\([*_#>~`\\-])/g, (_, char) => String.fromCharCode(0xe000 + char.charCodeAt()))
      .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1') // Links und Bilder
      .replace(/^[ \t]*(?:([-*_=])[ \t]*)(?:\1[ \t]*){2,}$/gm, '') // Trennlinien
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, '') // Überschriften
      .replace(/^[ \t]*>[ \t]?/gm, '') // Zitate
      .replace(/^([ \t]*)\*[ \t]+/gm, '$1- ') // Listen
      .replace(/\*\*([^*]*(?:\*(?!\*)[^*]*)*)\*\*/g, '$1') // fett
      .replace(/(?<![*\p{L}\p{N}])\*(?=\S)([^*\n]*[^*\s])\*(?![*\p{L}\p{N}])/gu, '$1') // kursiv mit *
      .replace(/(?<![\p{L}\p{N}_/])_(?=\S)([^_\n]*[^_\s])_(?![\p{L}\p{N}_/])/gu, '$1') // kursiv mit _
      .replace(/[\ue000-\ue07f]/g, char => String.fromCharCode(char.charCodeAt() - 0xe000))
  );
}

// '1:02:30' (Tage), '2:30' oder '45' -> Minuten
function parseDuration(duration) {
  const parts = String(duration || '').match(/\d+/g) ?? [30];
  const [minutes, hours = 0, days = 0] = parts.map(Number).reverse();
  return days * 1440 + hours * 60 + minutes;
}

// 'pt-BR' -> 'pt', das Land ist hier unwichtig
const baseLanguages = codes => [...new Set(codes.map(code => code.trim().split('-')[0]).filter(Boolean))];

function readTalk(id, room, event) {
  const abstract = stripHtml(stripMarkdown(event.abstract));
  const description = stripHtml(stripMarkdown(event.description));
  const title = stripHtml(event.title);
  const subtitle = stripHtml(event.subtitle);
  // Oft beginnt die Beschreibung mit der Zusammenfassung, dann nicht doppelt zeigen
  const repeated = abstract && description.includes(abstract.slice(0, 80));
  const text = repeated ? description : [abstract, description].filter(Boolean).join('\n\n');
  const head = fold(`${title} ${subtitle}\n`);
  const body = fold(text);
  const languages = baseLanguages((event.language || '').split(','));
  return {
    id,
    t: title,
    s: subtitle,
    d: text,
    ts: Date.parse(event.date) / 1000,
    min: parseDuration(event.duration),
    room,
    track: event.track?.name ?? event.track ?? '',
    type: event.type || '',
    lang: languages[0] || '',
    langs: languages,
    into: baseLanguages(event.interpretations || []), // Sprachen der Simultanübersetzung
    norec: event.do_not_record === true,
    who: (event.persons || []).map(person => person.public_name || person.name || ''),
    url: event.url || '',
    // Themen brauchen in langen Texten zwei Erwähnungen, die genaueren Schlagwörter nur eine
    tp: findTags(TOPIC_PATTERNS, head, body, 4, 2),
    kw: findTags(KEYWORD_PATTERNS, head, body, 10, 1),
  };
}

async function buildTalks(json) {
  const events = new Map();
  for (const day of (json.schedule || json).conference.days) {
    for (const [room, list] of Object.entries(day.rooms || {})) {
      for (const event of list) events.set(String(event?.guid || event?.id || ''), [room, event]);
    }
  }

  const talks = [];
  let pause = performance.now();
  for (const [id, [room, event]] of events) {
    if (performance.now() - pause > 30) {
      await new Promise(resolve => setTimeout(resolve)); // Oberfläche bedienbar halten
      pause = performance.now();
    }
    try {
      const talk = readTalk(id, room, event);
      if (id && talk.t && Number.isFinite(talk.ts)) talks.push(talk);
    } catch (e) {
      console.warn('Termin nicht lesbar', id, e); // einer allein soll den Abruf nicht aufhalten
    }
  }

  // Was nur zu einem Vortrag passt, sagt nichts über andere aus
  const titles = {};
  for (const talk of talks) for (const keyword of talk.kw) (titles[keyword] ??= new Set()).add(talk.t);
  for (const talk of talks) talk.kw = talk.kw.filter(keyword => titles[keyword].size > 1);

  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return talks.sort((a, b) => a.ts - b.ts || compare(a.room, b.room) || compare(a.id, b.id));
}

async function main([source, target]) {
  const fs = require('fs');
  const talks = await buildTalks(JSON.parse(fs.readFileSync(source, 'utf8')));
  const output = '[\n' + talks.map(talk => JSON.stringify(talk)).join(',\n') + '\n]';
  fs.writeFileSync(target, output);
  // Diese Zeile liest der automatische Abgleich des Fahrplans
  console.log('HASH', require('crypto').createHash('sha256').update(output).digest('hex'), 'ANZAHL', talks.length);
}

if (typeof module !== 'undefined') {
  module.exports = {KEYWORDS, TOPICS, buildTalks, stripMarkdown};
  if (require.main === module) main(process.argv.slice(2));
}
