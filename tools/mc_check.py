# 毎日難問「数英チャレンジ」: 数学の答えを総当たりで確かめる  python3 tools/mc_check.py (mc-problems.js の答えとくらべる)
import math, itertools
from fractions import Fraction
from math import gcd, comb, isqrt
def divs(n): return [d for d in range(1,n+1) if n%d==0]
def nd(n):
    c=0
    for d in range(1,isqrt(n)+1):
        if n%d==0: c+= 1 if d*d==n else 2
    return c
def sq(n): return n>=0 and isqrt(n)**2==n
A={}
A['m01']=sum(n for n in range(1,200) if sq(n*n+20*n+19))
A['m02']=sum(1 for n in range(1,2027) if sum(map(int,str(n)))%7==0)
A['m03']=pow(2,2026,1000)
A['m04']=sum(1 for x in range(1,21) for y in range(x+1,21) for z in range(y+1,21) if x+y+z==20)
A['m05']=sum(1 for n in range(1,1001) if nd(n)==4 and nd(n+1)==4)
A['m06']=sum(1 for a in range(1,31) for b in range(a,31) for c in range(b,31) if a+b+c==30 and a+b>c)
cnt=0
for p in itertools.permutations(range(1,11)):
    if all(abs(p[i]-p[i+1])<=2 for i in range(9)): cnt+=1
A['m07']=cnt
A['m08']=sum(1 for n in range(1,2027) if n*n%1000==1)
# obtuse triangles from regular 12-gon vertices
cnt=0
pts=[(math.cos(2*math.pi*k/12),math.sin(2*math.pi*k/12)) for k in range(12)]
for a,b,c in itertools.combinations(range(12),3):
    P=[pts[a],pts[b],pts[c]]
    for i in range(3):
        u=(P[(i+1)%3][0]-P[i][0],P[(i+1)%3][1]-P[i][1]); v=(P[(i+2)%3][0]-P[i][0],P[(i+2)%3][1]-P[i][1])
        if u[0]*v[0]+u[1]*v[1] < -1e-9: cnt+=1; break
A['m09']=cnt
f=[0,1,1]
while len(f)<=2026: f.append(f[-1]+f[-2])
A['m10']=sum(1 for n in range(1,2027) if f[n]%7==0)
A['m11']=sum(1 for k in range(1,2026) if 2025%k==0 and k%2==1)  # ways as sum of consecutive positive ints = odd divisors
A['m12']=sum(1 for c in itertools.combinations(range(1,101),3) if sum(c)%3==0)
n=1
def z(n):
    s=0;p=5
    while p<=n: s+=n//p;p*=5
    return s
while z(n)<2026: n+=1
A['m13']=n
A['m14']=sum(1 for x in range(-10,11) for y in range(-10,11) if x*x+y*y<=100)
A['m15']=sum(1 for p in itertools.permutations('123456789') if int(''.join(p))%11==0)
A['m16']=sum(1 for n in range(1,101) if sum(divs(n))>2*n)
A['m17']=sum(1 for y in range(1,2026) for x in [isqrt(2025+y*y)] if x*x==2025+y*y)
A['m18']=sum(1 for n in range(1,101) if (3**n+4**n)%25==0)
A['m19']=4  # max abc
A['m20']=len({tuple(sorted((a,b))) for a in range(1,65) for b in range(1,65) if a*a+b*b==65*65})
A['m21']=pow(2026,2026,100)
A['m22']=sum(1 for n in range(1,10001) if bin(n).count('1')==3)
A['m23']=comb(16,8)//9
# 4x6 grid lattice paths from (0,0) to (6,4) avoiding (2,3)? define grid 6 right 4 up avoid point (3,2)
def paths(W,H,bad):
    dp=[[0]*(H+1) for _ in range(W+1)]; dp[0][0]=1
    for x in range(W+1):
        for y in range(H+1):
            if (x,y)==(0,0): continue
            if (x,y) in bad: dp[x][y]=0; continue
            dp[x][y]=(dp[x-1][y] if x else 0)+(dp[x][y-1] if y else 0)
    return dp[W][H]
A['m24']=paths(6,4,{(3,2),(2,1)})
A['m25']=sum(1 for r in range(13) for c in itertools.combinations(range(1,13),r) if all(c[i+1]-c[i]>1 for i in range(len(c)-1)))
def phi(n): return sum(1 for k in range(1,n+1) if gcd(k,n)==1)
A['m26']=sum(1 for n in range(1,200) if phi(n)==24)
_s={n//2+n//3+n//6 for n in range(1,3000)}
A['m27']=sum(1 for v in range(1,1001) if v in _s)
A['m28']=sum(1 for n in range(1,2027) if n%2 and n%3 and n%5)
A['m29']=sum(1 for n in range(1,1001) if list(str(n))==sorted(str(n)) and '0' not in str(n))
A['m30']=sum(1 for p in itertools.product('HT',repeat=10) if 'HHH' not in ''.join(p))
def b7(n):
    s=''
    while n: s=str(n%7)+s; n//=7
    return s
A['m31']=sum(n for n in range(49,343) if b7(n)==b7(n)[::-1] and str(n)==str(n)[::-1])
A['m32']=next(n for n in range(1,100) if any((n*n+n+41)%p==0 for p in range(2,n*n+n+41) if p*p<=n*n+n+41))
A['m33']=sum(1 for a in range(1,361) for b in range(a,361) if 360%(a*b)==0 and 360//(a*b)>=b)
A['m34']=sum(1 for x in range(1024) if x*x%1024==1)
A['m35']=sum(isqrt(k) for k in range(1,101))
A['m36']=sum(1 for a in range(1,100) if gcd(a,100-a)==1)
A['m37']=sum(1 for n in range(1,1001) if n*(n+1)//2%100==0)
A['m38']=sum(1 for p in itertools.product(range(1,7),repeat=4) if math.prod(p)==36)
# extra harder
A['m39']=sum(1 for a in range(1,101) for b in range(1,101) if (a*a+b*b)%(a+b)==0 and a<b)
A['m40']=sum(1 for n in range(1,1000) if sum(int(d)**3 for d in str(n))%n==0)
A['m41']=sum(1 for s in itertools.product(range(3),repeat=8) if all(s[i]!=s[i+1] for i in range(7)) and s[0]!=s[7])
A['m42']=next(n for n in range(2,10**5) if (pow(2,n,n)-2)%n==0 and any(n%p==0 for p in range(2,isqrt(n)+1)))
import json,subprocess,sys
P=json.loads(subprocess.check_output(['node','-e',"const M=require('./mc-problems.js');console.log(JSON.stringify(M.MATH.map(p=>[p.id,p.a])))"]))
bad=[(i,a,A.get(i)) for i,a in P if A.get(i)!=a]
print('checked',len(P),'mismatch',bad); sys.exit(1 if bad else 0)
