import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { AdminReservation, AdminService } from '../../../../core/services/admin.service';
import { TicketApiService } from '../../../../core/services/ticket.service';
import { AuthService } from '../../../../core/services/auth.service';
import { TripService } from '../../../../core/services/trip';
import { TicketResponse } from '../../../../core/models/ticket.model';
import { Trip } from '../../../trips/models/trip';
import { DatePipe } from '@angular/common';
import { catchError, forkJoin, of } from 'rxjs';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination';

@Component({
  selector: 'app-admin-reservations',
  standalone: true,
  imports: [DatePipe, PaginationComponent],
  templateUrl: './admin-reservations.html',
  styleUrl: './admin-reservations.css',
})
export class AdminReservations implements OnInit {
  private adminService = inject(AdminService);
  private ticketApi = inject(TicketApiService);
  private authService = inject(AuthService);
  private tripService = inject(TripService);

  readonly pageSize = 8;
  readonly currentPage = signal(1);
  reservations = signal<AdminReservation[]>([]);
  travelerNamesByReservation = signal<Record<number, string>>({});
  travelerNamesByUserId = signal<Record<number, string>>({});
  loading = signal(true);
  error = signal('');
  success = signal('');
  filterStatus = signal<string>('ALL');

  selectedReservation = signal<AdminReservation | null>(null);
  selectedTrip = signal<Trip | null>(null);
  selectedTicket = signal<TicketResponse | null>(null);
  detailsLoading = signal(false);

  filtered = computed(() => {
    const filter = this.filterStatus();
    const all = this.reservations();
    if (filter === 'ALL') return all;
    return all.filter(r => this.normalizeStatus(r.status) === filter);
  });

  paginated = computed(() => {
    const list = this.filtered();
    const maxPage = Math.max(1, Math.ceil(list.length / this.pageSize));
    const page = Math.min(this.currentPage(), maxPage);
    const start = (page - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  });

  readonly filterOptions = [
    { key: 'ALL', label: 'Toutes les réservations' },
    { key: 'CONFIRMED', label: 'Confirmées' },
    { key: 'PENDING', label: 'En attente' },
    { key: 'CANCELLED', label: 'Annulées' },
    { key: 'EXPIRED', label: 'Expirées' },
  ];

  ngOnInit(): void {
    this.loadReservations();
  }

  loadReservations(): void {
    this.loading.set(true);
    this.error.set('');
    this.adminService.getAllReservations().subscribe({
      next: (res) => {
        const sorted = [...(res || [])].sort((a, b) => {
          const dateDiff = this.parseDateMs(b.createdAt) - this.parseDateMs(a.createdAt);
          return dateDiff !== 0 ? dateDiff : b.id - a.id;
        });
        this.reservations.set(sorted);
        this.loading.set(false);
        this.resolveTravelerNames(sorted);
      },
      error: () => {
        this.error.set('Impossible de charger les réservations. Vérifiez que reservation-service est démarré.');
        this.loading.set(false);
      },
    });
  }

  private parseDateMs(value?: string | number[]): number {
    if (!value) return 0;
    if (Array.isArray(value)) {
      const [y, m = 1, d = 1, h = 0, min = 0, s = 0] = value;
      return new Date(y, m - 1, d, h, min, s).getTime();
    }
    const ms = Date.parse(value);
    return isNaN(ms) ? 0 : ms;
  }

  private resolveTravelerNames(list: AdminReservation[]): void {
    const currentUser = this.authService.currentUser();
    if (currentUser?.id && currentUser.fullName) {
      this.travelerNamesByUserId.update((map) => ({
        ...map,
        [currentUser.id]: currentUser.fullName,
      }));
    }

    const confirmed = list.filter((r) => this.normalizeStatus(r.status) === 'CONFIRMED');
    if (confirmed.length === 0) return;

    const requests = confirmed.map((r) =>
      this.ticketApi.getTicketByReservation(r.id).pipe(catchError(() => of(null)))
    );

    forkJoin(requests).subscribe((tickets) => {
      const byRes: Record<number, string> = { ...this.travelerNamesByReservation() };
      const byUser: Record<number, string> = { ...this.travelerNamesByUserId() };

      tickets.forEach((ticket, index) => {
        if (ticket?.travelerName) {
          const res = confirmed[index];
          byRes[res.id] = ticket.travelerName;
          const uid = res.travelerId || res.userId;
          if (uid && !byUser[uid]) {
            byUser[uid] = ticket.travelerName;
          }
        }
      });

      this.travelerNamesByReservation.set(byRes);
      this.travelerNamesByUserId.set(byUser);
    });
  }

  setFilter(status: string): void {
    this.filterStatus.set(status);
    this.currentPage.set(1);
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

  cancelReservation(r: AdminReservation): void {
    if (!confirm(`Confirmer l'annulation de la réservation #${r.id} ?`)) return;
    this.adminService.cancelReservation(r.id).subscribe({
      next: () => {
        this.success.set(`La réservation #${r.id} a été annulée avec succès.`);
        this.loadReservations();
      },
      error: () => this.error.set("Impossible d'annuler cette réservation."),
    });
  }

  normalizeStatus(status: string): string {
    if (!status) return 'UNKNOWN';
    const s = status.toUpperCase();
    if (s === 'CONFIRMED' || s === 'CONFIRMEE') return 'CONFIRMED';
    if (s === 'PENDING' || s === 'EN_ATTENTE') return 'PENDING';
    if (s === 'CANCELLED' || s === 'ANNULEE') return 'CANCELLED';
    if (s === 'EXPIRED' || s === 'EXPIREE') return 'EXPIRED';
    return s;
  }

  statusLabel(status: string): string {
    const norm = this.normalizeStatus(status);
    const labels: Record<string, string> = {
      CONFIRMED: 'Confirmée',
      PENDING: 'En attente',
      CANCELLED: 'Annulée',
      EXPIRED: 'Expirée',
    };
    return labels[norm] ?? status;
  }

  getStatusClass(status: string): string {
    return 'status-' + this.normalizeStatus(status).toLowerCase();
  }

  canCancel(status: string): boolean {
    const norm = this.normalizeStatus(status);
    return norm === 'PENDING' || norm === 'CONFIRMED';
  }

  getSeatDisplay(r: AdminReservation): string {
    if (r.seatNumber) return `Siège ${r.seatNumber}`;
    if (r.seatNumbers && r.seatNumbers.length > 0) return `Sièges: ${r.seatNumbers.join(', ')}`;
    if (r.seatId) return `Siège #${r.seatId}`;
    return '—';
  }

  getTravelerId(r: AdminReservation): number | string {
    return r.travelerId || r.userId || '—';
  }

  getTravelerDisplay(r: AdminReservation): string {
    const byRes = this.travelerNamesByReservation()[r.id];
    if (byRes) return byRes;
    const uid = r.travelerId || r.userId;
    if (uid && this.travelerNamesByUserId()[uid]) {
      return this.travelerNamesByUserId()[uid];
    }
    return uid ? `Voyageur #${uid}` : 'Voyageur inconnu';
  }

  openDetails(r: AdminReservation): void {
    this.selectedReservation.set(r);
    this.selectedTrip.set(null);
    this.selectedTicket.set(null);
    this.detailsLoading.set(true);

    forkJoin({
      trip: this.tripService.getTripById(r.tripId).pipe(catchError(() => of(undefined))),
      ticket: this.ticketApi.getTicketByReservation(r.id).pipe(catchError(() => of(null))),
    }).subscribe(({ trip, ticket }) => {
      this.selectedTrip.set(trip ?? null);
      this.selectedTicket.set(ticket);
      if (ticket?.travelerName) {
        this.travelerNamesByReservation.update((m) => ({ ...m, [r.id]: ticket.travelerName }));
      }
      this.detailsLoading.set(false);
    });
  }

  closeDetails(): void {
    this.selectedReservation.set(null);
    this.selectedTrip.set(null);
    this.selectedTicket.set(null);
    this.detailsLoading.set(false);
  }
}
