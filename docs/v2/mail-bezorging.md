# Mail komt in "Ongewenst" (Outlook/Hotmail)

SPF, DKIM en DMARC slagen (`spf=pass`, `dkim=pass`, `dmarc=pass`), toch geeft Microsoft SCL 5 (ongewenst). Dat is
reputatie plus inhoud. Aangepast in de app:

- **Afzendernaam = de organisatie** (bijv. "Dartclub De Pijl"), het adres blijft dat uit `MAIL_AFZENDER`.
  De groet onderaan noemt dezelfde naam.
- **Geen Reply-To als die gelijk is aan de ontvanger** (de organisator schrijft zichzelf in). Anders blijft
  Reply-To het adres van de organisator.
- **Nette tekstversie**: witregels tussen alinea's, `<br>` wordt een nieuwe regel, geen losse HTML-entiteiten.
- **HTML met `<head>`** (charset, titel) en een regel waarom je de mail krijgt.

Buiten de app (DNS en gewoonte), op volgorde van effect:

1. Laat ontvangers de eerste keer op **"Geen ongewenste e-mail"** klikken of het adres als contact opslaan.
   Microsoft leert dat per afzender.
2. Gebruik als afzender een adres waar je ook op kunt antwoorden, bijv. `toernooi@oosterloo.network` in plaats van
   `noreply@…` (`MAIL_AFZENDER`, opnieuw `sudo darttoernooi`).
3. Zet DMARC strenger zodra alles goed gaat: `p=quarantine` (nu `p=none`, zie `action=none` in de header).
4. Stuur eerst een paar mails naar eigen adressen bij Outlook en markeer ze als "geen ongewenst": een nieuw domein
   heeft nog geen reputatie.
