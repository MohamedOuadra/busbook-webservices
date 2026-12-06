import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { AdminReservation, AdminService, Bus } from '../../../../core/services/admin.service';
import { Trip } from '../../../trips/models/trip';
import { RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { catchError, forkJoin, of } from 'rxjs';

export type DashboardPeriodFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [RouterLink, DecimalPipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class AdminDashboard implements OnInit {
  private adminService = inject(AdminService);

  private readonly trips = signal<Trip[]>([]);
  private readonly buses = signal<Bus[]>([]);
  private readonly reservations = signal<AdminReservation[]>([]);

  readonly periodFilter = signal<DashboardPeriodFilter>('ALL');
  readonly loading = signal(true);

  readonly periodOptions: { key: DashboardPeriodFilter; label: string }[] = [
    { key: 'ALL', label: 'Total' },
    { key: 'TODAY', label: "Aujourd'hui" },
    { key: 'WEEK', label: '7 derniers jours' },
    { key: 'MONTH', label: '30 derniers jours' },
  ];

  private readonly tripPriceMap = computed(() => {
    const map = new Map<number, number>();
    for (const t of this.trips()) {
      map.set(t.id, Number(t.prix) || 0);
    }
    return map;
  });

  private readonly filteredTrips = computed(() => {
    const period = this.periodFilter();
    const list = this.trips();
    if (period === 'ALL') return list;
    return list.filter((t) => this.matchesPeriod(t.dateDepart, period));
  });

  private readonly filteredReservations = computed(() => {
    const period = this.periodFilter();
    const list = this.reservations();
    if (period === 'ALL') return list;
    return list.filter((r) => this.matchesPeriod(r.createdAt, period));
  });

  readonly totalTrips = computed(() => this.filteredTrips().length);
  readonly totalBuses = computed(() => this.buses().length);
  readonly totalReservations = computed(() => this.filteredReservations().length);

  readonly confirmedList = computed(() =>
    this.filteredReservations().filter(
      (r) => r.status === 'CONFIRMED' || (r.status as string) === 'CONFIRMEE'
    )
  );

  readonly confirmedReservations = computed(() => this.confirmedList().length);

  readonly confirmedRevenue = computed(() => {
    const prices = this.tripPriceMap();
    return this.confirmedList().reduce((sum, r) => {
      const amount = r.totalPrice ?? prices.get(r.tripId) ?? 0;
      return sum + Number(amount);
    }, 0);
  });

  ngOnInit(): void {
    forkJoin({
      trips: this.adminService.getTrips().pipe(catchError(() => of([] as Trip[]))),
      buses: this.adminService.getBuses().pipe(catchError(() => of([] as Bus[]))),
      reservations: this.adminService.getAllReservations().pipe(catchError(() => of([] as AdminReservation[]))),
    }).subscribe(({ trips, buses, reservations }) => {
      this.trips.set(trips || []);
      this.buses.set(buses || []);
      this.reservations.set(reservations || []);
      this.loading.set(false);
    });
  }

  setPeriodFilter(period: DashboardPeriodFilter): void {
    this.periodFilter.set(period);
  }

  private matchesPeriod(dateVal: string | number[] | undefined, period: DashboardPeriodFilter): boolean {
    if (period === 'ALL') return true;
    const ms = this.parseDateMs(dateVal);
    if (!ms) return false;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    if (period === 'TODAY') {
      const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
      return ms >= startOfToday && ms < endOfToday;
    }

    const days = period === 'WEEK' ? 7 : 30;
    const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
    return ms >= cutoff;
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
}
