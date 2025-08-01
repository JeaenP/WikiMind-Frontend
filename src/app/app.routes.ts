import { Routes } from '@angular/router';
import { HomePageComponent } from './wikimind/pages/home-page/home-page.component';

export const routes: Routes = [

    {
        path: '',
        component: HomePageComponent,
        title: 'WikiMind - Inicio'
    }
];
