# Collegare le azioni al modello

Usa vision_studio con op module e area rig per leggere l'esempio. Passa input per calcolare la posa. Per il film imposta il campo rig della scena, con gli stessi ID delle istanze.

Una sequenza di [azioni](studio11-function.md) in rig.sequence viene risolta secondo dipendenze, condizioni iniziali, durate e interpolazione. Per ciascun elemento di rig.bindings imposta id, signal come drum.speed, axis come rotation.y o position.x e gain. Il valore istantaneo moltiplicato per gain si somma alla posa locale. È una mappatura diretta, senza integrazione di velocità. Per una rotazione continua definisci un segnale di angolo.

Per i contatti usa rig.grasp o rig.fingering con gli input dei moduli omonimi. Un binding {"id":"mano","contact":"wrist"} colloca una radice sul polso calcolato. Sono disponibili shoulder, elbow, wrist, fingerContact, handPosition, bowContact, tip e frog. Nei silenzi e sulle corde vuote un contatto assente ritorna alla posizione di riposo. Il braccio usa una posa bersaglio. La traiettoria dell'arco deriva dagli eventi. Questi riferimenti richiedono un modello articolato per ottenere un personaggio completo. La presa irraggiungibile viene rifiutata.

Il campo performance della scena usa l'input del modulo performance e id per la parte da muovere. Cues numerici e mappa AV sono alternativi. Con AV il tempo deve coincidere con quello della scena. I controlli si applicano dopo rig e prima delle trasformazioni gerarchiche.

Per controllare la traiettoria di due pezzi salvati usa op audit con project, name, revision e input di questa forma.

```json
{"radii":{"piece":0.08,"grip":0.02},"steps":48,"pairs":[["piece","grip"]]}
```

I raggi sono ingombri mondo centrati sulle origini. Il controllo interpola i centri fra i campioni. Aumenta steps per gli archi stretti. Eventuali intersezioni fra sfere richiedono un controllo sulla forma reale. L'esito riguarda le coppie indicate.
