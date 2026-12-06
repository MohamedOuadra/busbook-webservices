import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminService, Bus, CreateTripRequest } from '../../../../core/services/admin.service';
import { Trip } from '../../../trips/models/trip';
import { DatePipe } from '@angular/common';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination';

@Component({
  selector: 'app-admin-trips',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, PaginationComponent],
  templateUrl: './admin-trips.html',
  styleUrl: './admin-trips.css',
})
export class AdminTrips implements OnInit {
  private adminService = inject(AdminService);
  private fb = inject(FormBuilder);

  readonly pageSize = 8;
  readonly currentPage = signal(1);
  trips = signal<Trip[]>([]);
  readonly paginatedTrips = computed(() => {
    const list = this.trips();
    const maxPage = Math.max(1, Math.ceil(list.length / this.pageSize));
    const page = Math.min(this.currentPage(), maxPage);
    const start = (page - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  });
  buses = signal<Bus[]>([]);
  loading = signal(true);
  saving = signal(false);
  error = signal('');
  success = signal('');

  showForm = signal(false);
  editingTrip = signal<Trip | null>(null);

  form: FormGroup = this.fb.group({
    villeDepart:  ['', Validators.required],
    villeArrivee: ['', Validators.required],
    dateDepart:   ['', Validators.required],
    dateArrivee:  ['', Validators.required],
    prix:         [null, [Validators.required, Validators.min(1)]],
    busId:        [null, Validators.required],
  });

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.adminService.getTrips().subscribe({
      next: trips => {
        this.trips.set(trips);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les trajets. Vérifiez que catalog-service est démarré.');
        this.loading.set(false);
      },
    });

    this.adminService.getBuses().subscribe({
      next: buses => this.buses.set(buses),
    });
  }

  openCreate(): void {
    this.form.reset();
    this.editingTrip.set(null);
    this.showForm.set(true);
    this.error.set('');
    this.success.set('');
  }

  openEdit(trip: Trip): void {
    this.editingTrip.set(trip);
    this.form.patchValue({
      villeDepart:  trip.villeDepart,
      villeArrivee: trip.villeArrivee,
      dateDepart:   this.toDateTimeLocal(trip.dateDepart),
      dateArrivee:  this.toDateTimeLocal(trip.dateArrivee),
      prix:         trip.prix,
      busId:        trip.bus?.id ?? null,
    });
    this.showForm.set(true);
    this.error.set('');
    this.success.set('');
  }

  private toDateTimeLocal(value: string | number[] | undefined): string {
    if (!value) return '';
    if (Array.isArray(value)) {
      const [y, m = 1, d = 1, h = 0, min = 0] = value;
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}`;
    }
    return String(value).substring(0, 16);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.editingTrip.set(null);
    this.form.reset();
  }

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }

    this.saving.set(true);
    this.error.set('');

    const raw = this.form.value;
    const payload: CreateTripRequest = {
      villeDepart: String(raw.villeDepart ?? '').trim(),
      villeArrivee: String(raw.villeArrivee ?? '').trim(),
      dateDepart: raw.dateDepart,
      dateArrivee: raw.dateArrivee,
      prix: Number(raw.prix),
      busId: Number(raw.busId),
    };
    const editing = this.editingTrip();

    const request$ = editing
      ? this.adminService.updateTrip(editing.id, payload)
      : this.adminService.createTrip(payload);

    request$.subscribe({
      next: () => {
        this.success.set(editing ? 'Trajet modifié avec succès !' : 'Trajet créé avec succès !');
        this.saving.set(false);
        this.closeForm();
        this.loadAll();
      },
      error: (err) => {
        if (editing && err.status === 405) {
          this.error.set(
            'Modification impossible : le backend catalog-service ne supporte pas encore PUT /api/trips/{id} (405 Method Not Allowed).'
          );
        } else {
          this.error.set(err.error?.message || err.message || 'Une erreur est survenue.');
        }
        this.saving.set(false);
      },
    });
  }

  deleteTrip(trip: Trip): void {
    if (!confirm(`Supprimer le trajet ${trip.villeDepart} vers ${trip.villeArrivee} ?`)) return;

    this.adminService.deleteTrip(trip.id).subscribe({
      next: () => {
        this.success.set('Trajet supprimé.');
        this.loadAll();
      },
      error: () => this.error.set('Impossible de supprimer ce trajet.'),
    });
  }

  hasError(field: string): boolean {
    const control = this.form.get(field);
    return !!(control?.invalid && control?.touched);
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }
}
