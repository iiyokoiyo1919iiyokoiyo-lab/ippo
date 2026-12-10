# 毎日難問「数理チャレンジ」: 数学の答えを総当たりで確かめる  python3 tools/mc_check.py (mc-problems.js の答えとくらべる)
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

# ===== 数学 I・A (a01〜a30) =====
from fractions import Fraction as Fr
def mn(fr): return fr.numerator+fr.denominator
def rnd(v):
    r=round(v); assert abs(v-r)<1e-6,(v); return r
def tri_R_r(a,b,c):
    s=(a+b+c)/2; S=math.sqrt(s*(s-a)*(s-b)*(s-c)); return a*b*c/(4*S), S/s
A['a01']=sum(1 for a in range(-100,101) if (lambda v: v*v-2*a*v+a+6>0)(min(max(a,0),2)))
A['a02']=min(k for k in range(-100,100) if (k+2)**2-4*(k+5)>0 and k+2>0 and k+5>0)
A['a03']=rnd(tri_R_r(math.sqrt(49+64-56),7,8)[0]**2)
R,r=tri_R_r(5,7,8); A['a04']=rnd(3*R*R+r*r)
sol=[(a,b) for a in range(0,30) for b in range(a+1,30) if 16+a+b==30 and sum((x-6)**2 for x in [3,5,8,a,b])==34]
assert len(sol)==1; A['a05']=sol[0][0]*sol[0][1]
A['a06']=sum(1 for n in range(1,301) if (n%4==0 or n%6==0) and n%9)
A['a07']=len({p for p in itertools.permutations('TOKYOTO') if 'OO' not in ''.join(p)})
A['a08']=mn(Fr(sum(1 for t in itertools.product(range(1,7),repeat=3) if max(t)==5),216))
A['a09']=mn((Fr(1,3)*Fr(2,5))/(Fr(1,3)*Fr(2,5)+Fr(2,3)*Fr(4,5)))
A['a10']=mn(Fr(sum(max(c) for c in itertools.combinations(range(1,7),2)),15))
seats=set()
for p in itertools.permutations('BBBBGGG'):
    if all(not(p[i]=='G' and p[(i+1)%7]=='G') for i in range(7)): seats.add(p)
A['a11']=len(seats)*math.factorial(4)*math.factorial(3)//7  # 区別した人の並び ÷ 回転 7
A['a12']=sum(1 for x in range(13) for y in range(13) for z in range(13) for w in range(13) if x+y+z+w==12 and x>=1 and y>=2)
A['a13']=rnd(6*4-3*2)  # AD² = AB·AC − BD·DC (BD:DC = 6:4)
bd=5*6/10; cos=(36+25-16)/(2*6*5); A['a13']=rnd(36+bd*bd-2*6*bd*cos)
A['a14']=4*(4+5)//3-3
B=(Fr(1),Fr(0)); C=(Fr(0),Fr(1)); P=(Fr(2,3),Fr(0)); Q=(Fr(0),Fr(3,4))
# B + t(Q−B) = C + s(P−C) を解く
# y から s = 1 − 3t/4、x の式 1 − t = (2/3)s に入れて t を求める (1 次なので 2 点で決まる)
g=lambda t: (1-t)-Fr(2,3)*(1-Fr(3,4)*t)
t=-g(Fr(0))/(g(Fr(1))-g(Fr(0))); assert g(t)==0; X=(1-t, t*Fr(3,4))
def area(p,q,r): return abs((q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1]))/2
A['a15']=int(area((0,0),B,C)/area(B,X,C))
A['a16']=sum(1 for x in range(1,1000) for y in range(1,1000) if 7*x+11*y==1000)
A['a17']=sum(1 for n in range(1,101) if (n*n+n+5)%7==0)
A['a18']=sum(1 for n in range(1,101) if gcd(n*n+3,n+2)==7)
A['a19']=next(n for n in range(1,10000) if nd(n)==12 and sum(1 for d in divs(n) if d%2)==4)
def ndig(n,b):
    k=0
    while n: n//=b; k+=1
    return k
A['a20']=sum(1 for n in range(1,1000) if ndig(n,5)==3 and ndig(n,7)==3)
sols=set()
for k in range(-4000,4001):
    a=Fr(k,1000); v=min(max(Fr(2),a),a+2)
    if v*v-4*v+3==0: sols.add(a)
A['a21']=int(sum(sols))
A['a22']=sum(1 for x in range(-50,51) if abs(x-3)+abs(x+5)<=12)
A['a23']=sum(a for a in range(-50,51) if sum(1 for x in range(-100,101) if x*x-(a+3)*x+3*a<0)==3)
A['a24']=sum(n for n in range(1,100) if sq(n*n+60))
x=(1+5**0.5)/2; A['a25']=rnd(x**5-x**-5)
# 円に内接: AC² = 4+9−12cosB = 16+25+40cosB
cb=Fr(4+9-16-25, 12+40); A['a26']=int(13*(13-12*cb))
A['a27']=mn(Fr(sum(1 for p in itertools.product('HT',repeat=6) if p.count('H')>=4),64))
A['a28']=sum(1 for t in itertools.combinations(range(1,10),3) if math.prod(t)%4==0)
A['a29']=mn(Fr(sum(1 for p in itertools.product(range(3),repeat=4) if len(set(p))!=2),81))
A['a30']=rnd((6**3/(6*math.sqrt(2)))**2)
import json,subprocess,sys
A['a31']=math.floor(400*math.sqrt(2-math.sqrt(2)))
def ip(n): return n>1 and all(n%d for d in range(2,isqrt(n)+1))
A['a32']=[p**q+q**p for p in range(2,60) for q in range(p+1,60) if ip(p) and ip(q) and ip(p**q+q**p)][0]
A['a33']=mn(Fr(sum(1 for t in itertools.product(range(1,7),repeat=4) if math.prod(t)%12==0),6**4))
A['a34']=sum(1 for x in range(-60,61) for y in range(-10,11) if x*x-6*x*y+13*y*y<=100)
from itertools import product as _pr
from fractions import Fraction as _F
_f=_F(sum(1 for w in _pr('12',repeat=10) if int(''.join(w))%6==0),2**10); A['a35']=_f.numerator+_f.denominator
P=json.loads(subprocess.check_output(['node','-e',"const M=require('./mc-problems.js');console.log(JSON.stringify([...M.MATH,...M.MATH_IA].map(p=>[p.id,p.a])))"]))
bad=[(i,a,A.get(i)) for i,a in P if A.get(i)!=a]
print('checked',len(P),'mismatch',bad); sys.exit(1 if bad else 0)
