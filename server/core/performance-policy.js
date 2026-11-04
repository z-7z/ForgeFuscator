const LARGE_SOURCE_BYTES=128*1024;
function applyPerformancePolicy(config,sourceBytes){const large=sourceBytes>=LARGE_SOURCE_BYTES;return {...config,controlFlow:config.controlFlow&&!large,performanceProfile:large?'light':'balanced'} }
module.exports={applyPerformancePolicy,LARGE_SOURCE_BYTES};
