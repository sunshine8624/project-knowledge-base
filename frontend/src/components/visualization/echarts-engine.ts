import { init, use } from 'echarts/core'
import { BarChart, GraphChart, PieChart, SankeyChart, TreeChart } from 'echarts/charts'
import { AriaComponent, DataZoomComponent, GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'

use([BarChart, GraphChart, PieChart, SankeyChart, TreeChart, AriaComponent, DataZoomComponent, GridComponent, LegendComponent, TitleComponent, TooltipComponent, SVGRenderer])

export { init }
