import { Routes } from '@angular/router';
import { RegistriesDetail } from './pages/registries-detail/registries-detail';
import { RegistriesList } from './pages/registries-list/registries-list';

export const REGISTRIES_ROUTES: Routes = [
  { path: '', component: RegistriesList },
  { path: ':ref', component: RegistriesDetail },
];
