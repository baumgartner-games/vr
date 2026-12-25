// Spirula öffnet beim Training eine Live-Ansicht für das ganze Netz und lässt das nicht abstellen. Hiermit lauscht
// ein Programm nur noch auf dem Mac selbst: cc -dynamiclib nur-hier.c -o nur-hier.dylib, DYLD_INSERT_LIBRARIES=…
#include <netinet/in.h>
#include <sys/socket.h>

static int nur_hier(int s, const struct sockaddr *a, socklen_t n) {
  if (a && a->sa_family == AF_INET && n >= sizeof(struct sockaddr_in)) {
    struct sockaddr_in b = *(const struct sockaddr_in *)a;
    b.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    return bind(s, (struct sockaddr *)&b, sizeof b);
  }
  if (a && a->sa_family == AF_INET6 && n >= sizeof(struct sockaddr_in6)) {
    struct sockaddr_in6 b = *(const struct sockaddr_in6 *)a;
    b.sin6_addr = in6addr_loopback;
    return bind(s, (struct sockaddr *)&b, sizeof b);
  }
  return bind(s, a, n);
}

__attribute__((used, section("__DATA,__interpose"))) static const struct { const void *neu, *alt; } tausch = {(const void *)nur_hier, (const void *)bind};
