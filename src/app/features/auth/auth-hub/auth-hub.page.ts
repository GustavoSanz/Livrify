import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';

@Component({
  selector: 'app-auth-hub',
  templateUrl: 'auth-hub.page.html',
  imports: [RouterLink, IonContent, IonIcon],
})
export class AuthHubPage {
  constructor() {
    addIcons({ arrowBackOutline });
  }
}
