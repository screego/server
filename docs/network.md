# Netwerk en privacy

RoomCast is bedoeld voor gebruik binnen je eigen netwerk:

- **Alle beeld loopt via de RoomCast-server.** Browsers gebruiken alleen de ingebouwde
  TURN-server (`iceTransportPolicy: relay`); er worden geen directe of externe verbindingen
  opgezet. Werkt een apparaat alleen als het de server kan bereiken, dan werkt RoomCast ook
  alleen in dat netwerk.
- **Rollen worden door de server afgedwongen.** Een schermlink (`mode=view`) kan alleen kijken,
  een presentatielink (`mode=share`) kan alleen delen en ontvangt geen beeld van anderen.
- **Alleen ruimtes uit het beheerportaal** kunnen gebruikt worden; onbekende ruimtes worden
  geweigerd.
- **Presenteren vereist de actuele code** van de ruimte (6 cijfers, staat op het scherm). Raden
  wordt per IP-adres beperkt (10 pogingen per minuut). Met "Nieuwe code na elke sessie" krijgt de
  ruimte na 3 minuten zonder presentatie een nieuwe code en worden achtergebleven presentatoren
  afgemeld.
- **Meekijken vereist de geheime schermlink.** Alleen het scherm in de ruimte heeft die. Via het
  beheerportaal maak je een nieuwe schermlink als de oude is uitgelekt.
- Codes, schermsleutels, agenda-links en het SharePoint-geheim staan alleen op de server
  (`ROOMCAST_DATA_DIR`) en worden nooit in de publieke configuratie meegestuurd.
- **Geen accounts voor gebruikers.** Alleen het beheerportaal heeft een login (één
  serviceaccount uit `.env`).

`ROOMCAST_TURN_DENY_PEERS` bepaalt naar welke adressen de TURN-server nooit mag doorsturen
(standaard loopback en link-local).
