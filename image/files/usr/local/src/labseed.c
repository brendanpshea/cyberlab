/* Every machine starts from the same snapshot, so without fresh entropy they would
 * all generate identical SSH keys. Mixes stdin into the kernel RNG and reseeds now. */
#include <fcntl.h>
#include <linux/random.h>
#include <sys/ioctl.h>
#include <unistd.h>
int main(void) {
    struct { struct rand_pool_info i; unsigned char b[64]; } p;
    int n = read(0, p.b, sizeof p.b), fd = open("/dev/urandom", O_RDWR);
    if (n < 32 || fd < 0) return 1;
    p.i.entropy_count = n * 8;
    p.i.buf_size = n;
    if (ioctl(fd, RNDADDENTROPY, &p)) return 2;
    return ioctl(fd, RNDRESEEDCRNG) ? 3 : 0;
}
