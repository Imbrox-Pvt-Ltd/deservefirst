. "$Q/env.sh"

H=$1; E=$2; WD=$3; OUT=$4
U=("/=>home" "/blogs/news=>blog" "/blogs/news?page=2=>blog2" "/blogs/news/tagged/harbour=>tag" "/blogs/news/tagged/%E5%A4%8F=>tagja" "/blogs/news/forty-one-frozen-mornings=>post" "/blogs/news/post=>postja" "/pages/about=>page" "/pages/contact=>contact" "/search=>search" "/search?q=harbour=>searchr" "/search?q=zzqq=>search0" "/policies/privacy-policy=>policy" "/nope=>404" "/fr-fr/=>fr-home" "/fr-fr/blogs/news=>fr-blog" "/fr-fr/blogs/news/forty-one-frozen-mornings=>fr-post" "/fr-fr/pages/contact=>fr-contact" "/fr-fr/search?q=zzqq=>fr-search0" "/fr-fr/nope=>fr-404")
node $Q/shots.mjs $E $WD $H.localhost $OUT "${U[@]}"
